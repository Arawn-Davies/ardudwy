// The mixer's checks: ports/core/test/run.sh. Known voices in, known samples out.
#include "../src/mixer.h"

#include <algorithm>
#include <cmath>
#include <cstdio>

static int failed = 0, ran = 0;
#define CHECK(what, ok) (ran++, (ok) ? void() : void((failed++, std::printf("FAILED: %s\n", what))))

constexpr int RATE = 48000;
static std::vector<int16_t> tone(float hz, float seconds, float loud = 0.5f) {
  std::vector<int16_t> x(size_t(seconds * 32000));
  for (size_t k = 0; k < x.size(); k++) x[k] = int16_t(loud * 32767 * std::sin(2 * M_PI * hz * double(k) / 32000));
  return x;
}
static std::vector<std::vector<int16_t>> takes() { return {tone(400, 1), tone(400, 0.1f), tone(8000, 1)}; }
using V = std::vector<VoiceAsked>;
static void ask(Mixer& m, const V& v) { m.want(reinterpret_cast<const float*>(v.data()), v.size()); }
static std::vector<float> hear(Mixer& m, float seconds) {
  std::vector<float> out(size_t(seconds * RATE) * 2);
  // (in the pieces a sound card asks for)
  for (size_t k = 0; k < out.size(); k += 1024) m.mix(&out[k], std::min<size_t>(1024, out.size() - k) / 2);
  return out;
}
static float loudness(const std::vector<float>& x, int side, float from = 0) {
  double s = 0;
  size_t n = 0;
  for (size_t k = size_t(from * RATE) * 2 + size_t(side); k < x.size(); k += 2, n++) s += x[k] * x[k];
  return float(std::sqrt(s / double(std::max<size_t>(1, n))));
}
static float crossings(const std::vector<float>& x, float from) {  // times a second it goes up through nothing: its pitch
  int n = 0;
  const size_t a = size_t(from * RATE) * 2;
  for (size_t k = a + 2; k < x.size(); k += 2) n += x[k - 2] < 0 && x[k] >= 0;
  return float(n) / (float(x.size() - a) / 2 / RATE);
}
static float jump(const std::vector<float>& x) {
  float most = 0;
  for (size_t k = 2; k < x.size(); k++) most = std::max(most, std::fabs(x[k] - x[k - 2]));
  return most;
}
// id, take, gain, pan, rate, cut, loop, delay, from
static VoiceAsked loop(float gain = 0.5f, float pan = 0, float rate = 1, float cut = 16000) { return {1, 0, gain, pan, rate, cut, 1, 0, 0}; }

int main() {
  {
    Mixer m(takes(), 32000, RATE);
    CHECK("nothing asked for, silence", loudness(hear(m, 0.1f), 0) == 0);
    ask(m, {loop()});
    const auto x = hear(m, 2.5f);
    CHECK("a loop goes on past its end", loudness(x, 0, 2.2f) > 0.05f);
    CHECK("both sides alike, from in front", std::fabs(loudness(x, 0, 0.5f) - loudness(x, 1, 0.5f)) < 0.001f);
    CHECK("at its own pitch, whatever the card's rate", std::fabs(crossings(x, 0.5f) - 400) < 4);
    // the most a 400 Hz tone that loud moves between two samples, and a little over
    CHECK("no clicks: not at the start, nor round the loop", jump(x) < 0.5f * 0.5f * 0.0524f * 1.3f);
    ask(m, {});
    const auto y = hear(m, 0.5f);
    CHECK("let go, it fades without a click", jump(y) < 0.5f * 0.5f * 0.0524f * 1.6f);
    CHECK("and is gone", loudness(y, 0, 0.4f) == 0 && m.playing() == 0);
  }
  {
    Mixer m(takes(), 32000, RATE);
    ask(m, {loop(0.5f, -0.9f)});
    const auto x = hear(m, 0.5f);
    CHECK("to the left", loudness(x, 0, 0.2f) > loudness(x, 1, 0.2f) * 3);
    ask(m, {loop(0.5f, 0.9f)});
    const auto y = hear(m, 0.6f);
    CHECK("moved across to the right, without a click", loudness(y, 1, 0.3f) > loudness(y, 0, 0.3f) * 3 && jump(y) < 0.03f);
  }
  {
    Mixer m(takes(), 32000, RATE);
    ask(m, {loop(0.5f, 0, 2)});
    CHECK("twice as fast, an octave up", std::fabs(crossings(hear(m, 1.5f), 0.5f) - 800) < 8);
  }
  {
    Mixer bright(takes(), 32000, RATE), dull(takes(), 32000, RATE);
    ask(bright, {{1, 2, 0.5f, 0, 1, 16000, 1, 0, 0}});
    ask(dull, {{1, 2, 0.5f, 0, 1, 700, 1, 0, 0}});
    CHECK("through a wall, the top's gone", loudness(hear(dull, 0.6f), 0, 0.3f) < loudness(hear(bright, 0.6f), 0, 0.3f) * 0.1f);
  }
  {
    Mixer m(takes(), 32000, RATE);
    const V once{{7, 1, 0.5f, 0, 1, 16000, 0, 0.2f, 0}};
    ask(m, once);
    const auto x = hear(m, 0.19f);
    CHECK("late, by as long as it was told", loudness(x, 0) == 0);
    CHECK("then heard", loudness(hear(m, 0.08f), 0) > 0.05f);
    hear(m, 0.3f);
    ask(m, once);
    CHECK("played once: not again, though it's still asked for", loudness(hear(m, 0.3f), 0) == 0);
    ask(m, {});
    ask(m, {{8, 1, 0.5f, 0, 1, 16000, 0, 0, 0}});
    CHECK("another of the same is", loudness(hear(m, 0.1f), 0) > 0.05f);
  }
  {
    Mixer m(takes(), 32000, RATE);
    V many;
    for (int k = 0; k < 40; k++) many.push_back({float(k + 1), 0, 1, 0, 1, 16000, 1, 0, 0});
    ask(m, many);
    const auto x = hear(m, 1);
    float most = 0;
    for (const float v : x) most = std::max(most, std::fabs(v));
    CHECK("forty at once: held down, never past full", most <= 1);
    CHECK("held down, not chopped off square", loudness(x, 0, 0.5f) < 0.9f);
  }
  {
    Mixer m(takes(), 32000, RATE);
    ask(m, {{1, 99, 1, 0, 1, 16000, 1, 0, 0}, {2, -1, 1, 0, 1, 16000, 1, 0, 0}, {3, 0, NAN, 0, 1, 16000, 1, 0, 0}, {4, 0, 0.5f, 0, NAN, 16000, 1, 0, 0}});
    const auto x = hear(m, 0.2f);
    CHECK("nonsense asked for is left out", loudness(x, 0) == 0);
  }
  std::printf("mixer: %d checks, %d failed\n", ran, failed);
  return failed ? 1 : 0;
}
