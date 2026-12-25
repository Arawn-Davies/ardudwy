// The game's sounds through SDL: the takes the build rendered from the web game's own (src/audio/render.ts, by
// ports/core/js/sounds.ts), mixed on SDL's audio thread (core/src/mixer.h).
#pragma once

#include <SDL.h>

#include <memory>
#include <string>

#include "mixer.h"

class Audio {
 public:
  /** `dir` holds sounds.json and sounds.pcm. Without them, or an audio device, it's silent. */
  explicit Audio(const std::string& dir);
  ~Audio();
  Audio(const Audio&) = delete;
  Audio& operator=(const Audio&) = delete;
  /** What should be sounding from now (the rules' soundFrame, `count` voices). */
  void want(const float* voices, size_t count);

 private:
  static void callback(void* self, Uint8* stream, int len);
  SDL_AudioDeviceID device_ = 0;
  std::unique_ptr<Mixer> mixer_;  // (the audio thread's, once it's going: SDL_LockAudioDevice)
};
