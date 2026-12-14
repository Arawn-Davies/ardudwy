// The game's sound effects through SDL: the takes the build rendered from the web game's own synth
// (src/audio/synth.ts, by ports/core/js/sounds.ts), mixed in the audio callback, several at once.
#pragma once

#include <SDL.h>

#include <map>
#include <string>
#include <vector>

class Audio {
 public:
  /** `dir` holds sounds.json and the takes (NAME-K.pcm). Without them, or an audio device, it's silent. */
  explicit Audio(const std::string& dir);
  ~Audio();
  Audio(const Audio&) = delete;
  Audio& operator=(const Audio&) = delete;
  /** Play a take of `name` ("smash", "cheer"), at random. */
  void play(const std::string& name);

 private:
  static void callback(void* self, Uint8* stream, int len);
  SDL_AudioDeviceID device_ = 0;
  std::map<std::string, std::vector<std::vector<int16_t>>> takes_;
  struct Voice {
    const std::vector<int16_t>* samples;
    size_t at;
  };
  std::vector<Voice> voices_;  // playing (guarded by SDL_LockAudioDevice)
};
