#include "audio.h"
#include "files.h"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <sstream>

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
  const std::string meta = readAll(dir + "sounds.json");
  if (meta.empty()) {
    std::printf("sound: no sounds in %s\n", dir.c_str());
    return;
  }
  const nlohmann::json j = nlohmann::json::parse(meta, nullptr, false);
  if (j.is_discarded()) return;
  const int rate = j.value("rate", 22050);
  for (const auto& [name, count] : j["takes"].items()) {
    for (int k = 0; k < count.get<int>(); k++) {
      const std::string bytes = readAll(dir + name + "-" + std::to_string(k) + ".pcm");
      std::vector<int16_t> s(bytes.size() / 2);
      std::copy_n(reinterpret_cast<const char*>(bytes.data()), s.size() * 2, reinterpret_cast<char*>(s.data()));
      if (!s.empty()) takes_[name].push_back(std::move(s));
    }
  }
  SDL_AudioSpec want{}, have{};
  want.freq = rate;
  want.format = AUDIO_S16SYS;
  want.channels = 1;
  want.samples = 1024;
  want.callback = &Audio::callback;
  want.userdata = this;
  device_ = SDL_OpenAudioDevice(nullptr, 0, &want, &have, 0);
  if (!device_) {
    std::printf("sound: no audio device (%s)\n", SDL_GetError());
    return;
  }
  SDL_PauseAudioDevice(device_, 0);
  std::printf("sound: %zu effects at %d Hz\n", takes_.size(), have.freq);
}

Audio::~Audio() {
  if (device_) SDL_CloseAudioDevice(device_);
}

void Audio::play(const std::string& name) {
  const auto it = takes_.find(name);
  if (!device_ || it == takes_.end() || it->second.empty()) return;
  const auto* take = &it->second[size_t(std::rand()) % it->second.size()];
  SDL_LockAudioDevice(device_);
  if (voices_.size() < 8) voices_.push_back({take, 0});
  SDL_UnlockAudioDevice(device_);
}

void Audio::callback(void* self, Uint8* stream, int len) {
  auto* a = static_cast<Audio*>(self);
  auto* out = reinterpret_cast<int16_t*>(stream);
  const int n = len / 2;
  for (int i = 0; i < n; i++) {
    int sum = 0;
    for (auto& v : a->voices_)
      if (v.at < v.samples->size()) sum += (*v.samples)[v.at++];
    out[i] = int16_t(std::clamp(sum, -32767, 32767));
  }
  a->voices_.erase(std::remove_if(a->voices_.begin(), a->voices_.end(), [](const Voice& v) { return v.at >= v.samples->size(); }), a->voices_.end());
}
