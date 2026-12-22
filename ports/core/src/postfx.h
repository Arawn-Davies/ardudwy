// What you've taken, on the screen: the web game puts a CSS filter on its canvas; here the scene is drawn
// into a texture and then onto the screen through the same colours (one matrix, src/shared/cssFilter.ts)
// and blur. Only used while something's in effect; the HUD is drawn after, untouched, as the web game's.
#pragma once

class PostFX {
 public:
  ~PostFX();
  /** Draw the scene into the texture from here (sized to the screen). */
  void begin(int width, int height);
  /** Onto the screen: rgb' = matrix · rgb + offset (row by row), blurred by `blur` pixels. */
  void end(const float matrix[9], const float offset[3], float blur, int width, int height);

 private:
  void make(int width, int height);
  unsigned fbo_ = 0, colour_ = 0, depth_ = 0, program_ = 0, vao_ = 0, vbo_ = 0;
  int w_ = 0, h_ = 0;
};
