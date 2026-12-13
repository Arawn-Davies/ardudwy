// The logo on a dark screen, shown while the world loads (the same logo as the web game's splash).
#pragma once

#include <string>

class Splash {
 public:
  /** Load the logo from `png` (if it can't be read, the splash is just the dark screen). */
  explicit Splash(const std::string& png);
  ~Splash();
  void draw(int width, int height);

 private:
  unsigned texture_ = 0, program_ = 0, vao_ = 0, vbo_ = 0;
  int logoW_ = 0, logoH_ = 0;
};
