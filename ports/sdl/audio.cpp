#include "audio.h"
#include "files.h"

#include <algorithm>
#include <cstdio>
#include <fstream>
#include <sstream>
#include <vector>

#include "json.hpp"

namespace {

std::string readAll(const std::string& path) {
  std::ifstream f(filePath(path), std::ios::binary);
  if (!f) return "";
  std::stringstream ss;
  ss << f.rdbuf();
  return ss.str();
}

}  // namespace

Audio::Audio(const std::string& dir) {
  const nlohmann::json j = nlohmann::json::parse(readAll(dir + "sounds.json"), nullptr, false);
  const std::string pcm = readAll(dir + "sounds.pcm");
  if (!j.is_object() || !j.contains("lengths") || pcm.empty()) {
    std::printf("sound: no sounds in %s\n", dir.c_str());
    return;
  }
  std::vector<std::vector<int16_t>> takes;
  size_t at = 0;
  for (const auto& length : j["lengths"]) {
    const size_t n = std::min(length.get<size_t>(), (pcm.size() - at) / 2);  // (a file cut short: what there is of it)
    std::vector<int16_t> s(n);
    std::copy_n(pcm.data() + at, n * 2, reinterpret_cast<char*>(s.data()));
    at += n * 2;
    takes.push_back(std::move(s));
  }
  SDL_AudioSpec want{}, have{};
  want.freq = 48000;
  want.format = AUDIO_F32SYS;
  want.channels = 2;
  want.samples = 512;  // a hundredth of a second
  want.callback = &Audio::callback;
  want.userdata = this;
  device_ = SDL_OpenAudioDevice(nullptr, 0, &want, &have, SDL_AUDIO_ALLOW_FREQUENCY_CHANGE);
  if (!device_) {
    std::printf("sound: no audio device (%s)\n", SDL_GetError());
    return;
  }
  std::printf("sound: %zu takes, out at %d Hz\n", takes.size(), have.freq);
  mixer_ = std::make_unique<Mixer>(std::move(takes), j.value("rate", 32000), have.freq);
  SDL_PauseAudioDevice(device_, 0);
}

Audio::~Audio() {
  if (device_) SDL_CloseAudioDevice(device_);
}

void Audio::want(const float* voices, size_t count) {
  if (!device_) return;
  SDL_LockAudioDevice(device_);
  mixer_->want(voices, count);
  SDL_UnlockAudioDevice(device_);
}

void Audio::callback(void* self, Uint8* stream, int len) {
  static_cast<Audio*>(self)->mixer_->mix(reinterpret_cast<float*>(stream), size_t(len) / (2 * sizeof(float)));
}
