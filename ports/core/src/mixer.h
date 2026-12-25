// The sounds playing, mixed to stereo: the voices the rules ask for each frame (src/audio/scene.ts), each a take bent
// to its pitch, dulled, and put to its side. No platform code: the shell's audio thread calls mix().
#pragma once

#include <cstddef>
#include <cstdint>
#include <vector>

/** One voice as the rules hand it over (src/audio/hear.ts packVoices, in this order). */
struct VoiceAsked {
  float id, take, gain, pan, rate, cut, loop, delay, from;
};
constexpr size_t kVoiceNumbers = 9;

class Mixer {
 public:
  /** `takes`: every take, 16-bit mono at `takeRate` samples a second; mixed out at `rate`. */
  Mixer(std::vector<std::vector<int16_t>> takes, int takeRate, int rate);
  /** What should be sounding from now: a voice with a new id starts, one no longer there fades away. */
  void want(const float* numbers, size_t count);
  /** `frames` pairs of samples, left and right. */
  void mix(float* out, size_t frames);
  size_t playing() const { return voices_.size(); }

 private:
  struct Voice {
    int id;
    const std::vector<int16_t>* take;
    double at;         // samples into the take
    double wait;       // frames till it starts
    float left, right; // as loud as it is now, and as loud as it's going to be
    float toLeft, toRight;
    float rate, toRate, cut, toCut;
    float low1 = 0, low2 = 0;  // the filter's
    bool loop, over = false, going = false;
  };
  std::vector<std::vector<int16_t>> takes_;
  std::vector<Voice> voices_;
  std::vector<int> spent_;  // ids played to their end while still asked for: not started again
  double step_;             // samples of a take to a frame, at its own pitch
  int rate_;
  float held_ = 1;  // how far everything's held down, when it's too loud together
};
