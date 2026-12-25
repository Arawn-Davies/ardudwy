#include "mixer.h"

#include <algorithm>
#include <cmath>

namespace {
constexpr float kPi = 3.14159265f;
constexpr float kEase = 0.025f;   // seconds a voice takes over most of a change (the web game's: src/ui/sound.ts)
constexpr float kLetGo = 0.02f;   // and to fade once it's let go
constexpr float kFull = 0.95f;
constexpr size_t kMost = 96;      // voices, those fading away among them
}  // namespace

Mixer::Mixer(std::vector<std::vector<int16_t>> takes, int takeRate, int rate) : takes_(std::move(takes)), step_(double(takeRate) / rate), rate_(rate) {}

void Mixer::want(const float* numbers, size_t count) {
  std::vector<int> asked;
  asked.reserve(count);
  for (size_t k = 0; k < count; k++) {
    const float* n = numbers + k * kVoiceNumbers;
    if (!std::all_of(n, n + kVoiceNumbers, [](float v) { return std::isfinite(v); })) continue;
    const VoiceAsked a{n[0], n[1], n[2], n[3], n[4], n[5], n[6], n[7], n[8]};
    const int take = int(a.take), id = int(a.id);
    if (a.take < 0 || take >= int(takes_.size()) || takes_[size_t(take)].size() < 2) continue;
    asked.push_back(id);
    const float side = (std::clamp(a.pan, -1.f, 1.f) + 1) * kPi / 4, gain = std::clamp(a.gain, 0.f, 4.f);
    const float left = gain * std::cos(side), right = gain * std::sin(side);
    const float rate = std::clamp(a.rate, 0.05f, 8.f), cut = std::clamp(a.cut, 40.f, 20000.f);
    const auto v = std::find_if(voices_.begin(), voices_.end(), [id](const Voice& o) { return o.id == id && !o.going; });
    if (v != voices_.end()) {
      v->toLeft = left;
      v->toRight = right;
      v->toRate = rate;
      v->toCut = cut;
      continue;
    }
    if (std::find(spent_.begin(), spent_.end(), id) != spent_.end() || voices_.size() >= kMost) continue;
    Voice n2;
    n2.id = id;
    n2.take = &takes_[size_t(take)];
    n2.loop = a.loop > 0.5f;
    n2.at = n2.loop ? std::clamp(double(a.from), 0.0, 0.999) * double(n2.take->size()) : 0;
    n2.wait = std::max(0.0, double(a.delay)) * rate_;
    // (a loop comes in from nothing; a bang starts as loud as it is)
    n2.left = n2.loop ? 0 : left;
    n2.right = n2.loop ? 0 : right;
    n2.toLeft = left;
    n2.toRight = right;
    n2.rate = n2.toRate = rate;
    n2.cut = n2.toCut = cut;
    voices_.push_back(n2);
  }
  const auto wanted = [&asked](int id) { return std::find(asked.begin(), asked.end(), id) != asked.end(); };
  for (auto& v : voices_)
    if (!wanted(v.id)) v.going = true;
  spent_.erase(std::remove_if(spent_.begin(), spent_.end(), [&wanted](int id) { return !wanted(id); }), spent_.end());
}

void Mixer::mix(float* out, size_t frames) {
  std::fill(out, out + frames * 2, 0.f);
  const float ease = 1 - std::exp(-1 / (kEase * float(rate_))), away = 1 - std::exp(-1 / (kLetGo * float(rate_)));
  for (auto& v : voices_) {
    size_t from = 0;
    if (v.wait > 0) {
      if (v.going) {  // (let go before it was ever heard)
        v.over = true;
        continue;
      }
      if (v.wait >= double(frames)) {
        v.wait -= double(frames);
        continue;
      }
      from = size_t(v.wait);
      v.wait = 0;
    }
    const std::vector<int16_t>& x = *v.take;
    const double size = double(x.size());
    // its pitch and its dullness moved on once a piece; its loudness every sample, so that nothing's heard to step
    const float on = 1 - std::exp(-float(frames) / (kEase * float(rate_)));
    v.rate += (v.toRate - v.rate) * on;
    v.cut += (v.toCut - v.cut) * on;
    const float open = 1 - std::exp(-2 * kPi * v.cut / float(rate_));
    const double by = step_ * double(v.rate);
    const float toLeft = v.going ? 0 : v.toLeft, toRight = v.going ? 0 : v.toRight, k = v.going ? away : ease;
    for (size_t i = from; i < frames; i++) {
      const size_t a = size_t(v.at), b = a + 1 < x.size() ? a + 1 : v.loop ? 0 : a;
      const float f = float(v.at - double(a));
      const float s = (float(x[a]) * (1 - f) + float(x[b]) * f) / 32768.f;
      v.low1 += (s - v.low1) * open;
      v.low2 += (v.low1 - v.low2) * open;
      v.left += (toLeft - v.left) * k;
      v.right += (toRight - v.right) * k;
      out[i * 2] += v.low2 * v.left;
      out[i * 2 + 1] += v.low2 * v.right;
      v.at += by;
      if (v.at >= size) {
        if (!v.loop) {
          v.over = true;
          break;
        }
        v.at = std::fmod(v.at, size);
      }
    }
    if (v.going && v.left < 1e-4f && v.right < 1e-4f) v.over = true;
  }
  for (const auto& v : voices_)
    if (v.over && !v.going) spent_.push_back(v.id);
  voices_.erase(std::remove_if(voices_.begin(), voices_.end(), [](const Voice& v) { return v.over; }), voices_.end());
  // too loud together, it's all held down (and let back up over a fifth of a second), not cut off square
  const float release = 1 - std::exp(-1 / (0.2f * float(rate_)));
  for (size_t i = 0; i < frames; i++) {
    const float most = std::max(std::fabs(out[i * 2]), std::fabs(out[i * 2 + 1]));
    held_ += (1 - held_) * release;
    if (most * held_ > kFull) held_ = kFull / most;
    out[i * 2] *= held_;
    out[i * 2 + 1] *= held_;
  }
}
