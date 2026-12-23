// Text on the screen (the HUD): a font baked to a texture at start, drawn as quads. UTF-8, with
// Latin-1 and Latin Extended-A (so Welsh's ŵ and ŷ show), shadowed like the web game's HUD.
#pragma once

#include <string>
#include <vector>

#include <glm/glm.hpp>

class Text {
 public:
  /** Bake `ttf` (a TrueType file); if it can't be read, nothing is drawn. */
  explicit Text(const std::string& ttf);
  ~Text();
  /** Start a frame's text on a `width` x `height` screen. */
  void begin(int width, int height);
  /** Or on a plane in the world: what's written is in its own units (x right, y down), `plane` taking them to
   * clip space (a sign standing where it's put, seen in perspective, not turned to face you). */
  void beginPlane(const glm::mat4& plane);
  /** Write `utf8` at (x, y) pixels from the top left, `size` px tall; `align` 0 left, 1 right, 0.5 centred. */
  void write(const std::string& utf8, float x, float y, float size, glm::vec3 colour = glm::vec3(1), float align = 0, float alpha = 1, float angle = 0);
  /** A straight line `width` pixels wide from (ax, ay) to (bx, by), drawn in order with the text. */
  void line(float ax, float ay, float bx, float by, float width, glm::vec3 colour, float alpha = 1);
  /** A filled panel, `w` x `h` pixels from (x, y), drawn in order with the text. */
  void rect(float x, float y, float w, float h, glm::vec3 colour, float alpha = 1);
  /** A filled disc, its edge smooth. */
  void disc(float x, float y, float radius, glm::vec3 colour, float alpha = 1);
  /** How wide `utf8` is at `size` px. */
  float width(const std::string& utf8, float size) const;
  /** Draw everything written since begin(). */
  void end();

 private:
  struct Glyph {
    float x0, y0, x1, y1, s0, t0, s1, t1, advance;
  };
  const Glyph* glyph(unsigned code) const;
  std::vector<Glyph> glyphs_;
  std::vector<unsigned> codes_;  // the code point of each glyph, in the same order
  std::vector<float> verts_;     // x, y, s, t, r, g, b, a per vertex
  unsigned texture_ = 0, program_ = 0, vao_ = 0, vbo_ = 0;
  int width_ = 1, height_ = 1;
  glm::mat4 plane_{1};
  bool onPlane_ = false;
  float bakedSize_ = 40;
};
