#include "text.h"
#include "files.h"

#include <algorithm>
#include <cmath>
#include <fstream>
#include <iterator>

#include "gl.h"

#define STB_TRUETYPE_IMPLEMENTATION
#include "stb_truetype.h"

namespace {

constexpr int ATLAS = 1024;
constexpr int SOLID = 4;  // texels of the solid block, bottom right
constexpr int DISC = 28;  // px across, about the size it's drawn
constexpr int DISC_X = ATLAS - SOLID - DISC - 4, DISC_Y = ATLAS - DISC - 2;

// the characters baked: printable ASCII, Latin-1, Latin Extended-A
const int RANGES[][2] = {{32, 95}, {160, 96}, {0x100, 128}, {0x2010, 0x30}, {0x2190, 0x10}, {0x2212, 1}};  // (and arrows, and the minus sign)  // ... and dashes, quotes, the ellipsis

const char* VS = R"(layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;
layout(location = 2) in vec4 aColour;
uniform vec2 uScreen;
uniform mat4 uPlane;     // (on a plane in the world: its units to clip space)
uniform float uOnPlane;
out vec2 vUv;
out vec4 vColour;
void main() {
  vUv = aUv;
  vColour = aColour;
  gl_Position = uOnPlane > 0.5 ? uPlane * vec4(aPos, 0.0, 1.0) : vec4(aPos.x / uScreen.x * 2.0 - 1.0, 1.0 - aPos.y / uScreen.y * 2.0, 0.0, 1.0);
}
)";

const char* FS = R"(in vec2 vUv;
in vec4 vColour;
uniform sampler2D uAtlas;
out vec4 outColour;
void main() { outColour = vec4(vColour.rgb, vColour.a * texture(uAtlas, vUv).r); }
)";

unsigned compile(unsigned kind, const char* src) {
  unsigned s = glCreateShader(kind);
  const char* parts[2] = {shaderHeader(), src};
  glShaderSource(s, 2, parts, nullptr);
  glCompileShader(s);
  return s;
}

/** The next code point of a UTF-8 string, from `i` (moved on past it). */
unsigned nextCode(const std::string& s, size_t& i) {
  const unsigned char c = s[i++];
  if (c < 0x80) return c;
  int extra = c >= 0xF0 ? 3 : c >= 0xE0 ? 2 : 1;
  unsigned code = c & (0x3F >> extra);
  while (extra-- > 0 && i < s.size()) code = (code << 6) | (s[i++] & 0x3F);
  return code;
}

}  // namespace

Text::Text(const std::string& ttf) {
  std::ifstream f(filePath(ttf), std::ios::binary);
  std::vector<unsigned char> font((std::istreambuf_iterator<char>(f)), std::istreambuf_iterator<char>());
  if (font.empty()) return;
  std::vector<unsigned char> atlas(size_t(ATLAS) * ATLAS);
  stbtt_pack_context pack;
  if (!stbtt_PackBegin(&pack, atlas.data(), ATLAS, ATLAS, 0, 1, nullptr)) return;
  stbtt_PackSetOversampling(&pack, 2, 2);
  for (const auto& r : RANGES) {
    std::vector<stbtt_packedchar> chars(r[1]);
    stbtt_PackFontRange(&pack, font.data(), 0, bakedSize_, r[0], r[1], chars.data());
    for (int k = 0; k < r[1]; k++) {
      stbtt_aligned_quad q;
      float x = 0, y = 0;
      stbtt_GetPackedQuad(chars.data(), ATLAS, ATLAS, k, &x, &y, &q, 0);
      glyphs_.push_back({q.x0, q.y0, q.x1, q.y1, q.s0, q.t0, q.s1, q.t1, chars[k].xadvance});
      codes_.push_back(unsigned(r[0] + k));
    }
  }
  stbtt_PackEnd(&pack);
  // a solid block in the corner, for panels (rect())
  for (int j = ATLAS - SOLID; j < ATLAS; j++)
    for (int i = ATLAS - SOLID; i < ATLAS; i++) atlas[size_t(j) * ATLAS + i] = 255;
  // and a disc beside it (disc()), clear for a pixel round
  for (int j = 0; j < DISC + 2; j++)
    for (int i = 0; i < DISC + 2; i++) {
      const float out = std::hypot(float(i) + 0.5f - (DISC + 2) / 2.0f, float(j) + 0.5f - (DISC + 2) / 2.0f) - DISC / 2.0f;
      atlas[size_t(DISC_Y + j) * ATLAS + size_t(DISC_X + i)] = static_cast<unsigned char>(255 * std::clamp(0.5f - out, 0.0f, 1.0f));
    }

  glGenTextures(1, &texture_);
  glBindTexture(GL_TEXTURE_2D, texture_);
  glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
  glTexImage2D(GL_TEXTURE_2D, 0, GL_R8, ATLAS, ATLAS, 0, GL_RED, GL_UNSIGNED_BYTE, atlas.data());
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  program_ = glCreateProgram();
  glAttachShader(program_, compile(GL_VERTEX_SHADER, VS));
  glAttachShader(program_, compile(GL_FRAGMENT_SHADER, FS));
  glLinkProgram(program_);
  glGenVertexArrays(1, &vao_);
  glBindVertexArray(vao_);
  glGenBuffers(1, &vbo_);
  glBindBuffer(GL_ARRAY_BUFFER, vbo_);
  glEnableVertexAttribArray(0);
  glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 8 * sizeof(float), nullptr);
  glEnableVertexAttribArray(1);
  glVertexAttribPointer(1, 2, GL_FLOAT, GL_FALSE, 8 * sizeof(float), reinterpret_cast<void*>(2 * sizeof(float)));
  glEnableVertexAttribArray(2);
  glVertexAttribPointer(2, 4, GL_FLOAT, GL_FALSE, 8 * sizeof(float), reinterpret_cast<void*>(4 * sizeof(float)));
  glBindVertexArray(0);
}

Text::~Text() {
  if (texture_) glDeleteTextures(1, &texture_);
  if (vbo_) glDeleteBuffers(1, &vbo_);
  if (vao_) glDeleteVertexArrays(1, &vao_);
  if (program_) glDeleteProgram(program_);
}

const Text::Glyph* Text::glyph(unsigned code) const {
  auto it = std::lower_bound(codes_.begin(), codes_.end(), code);
  if (it == codes_.end() || *it != code) it = std::lower_bound(codes_.begin(), codes_.end(), unsigned('?'));
  return &glyphs_[size_t(it - codes_.begin())];
}

void Text::begin(int width, int height) {
  width_ = width;
  height_ = height;
  onPlane_ = false;
  verts_.clear();
}

void Text::beginPlane(const glm::mat4& plane) {
  plane_ = plane;
  onPlane_ = true;
  verts_.clear();
}

float Text::width(const std::string& utf8, float size) const {
  if (!texture_) return 0;
  float total = 0;
  for (size_t i = 0; i < utf8.size();) total += glyph(nextCode(utf8, i))->advance * size / bakedSize_;
  return total;
}

void Text::rect(float x, float y, float w, float h, glm::vec3 colour, float alpha) {
  if (!texture_) return;
  const float s = (ATLAS - SOLID / 2.0f) / ATLAS;  // the middle of the solid block
  const float quad[6][2] = {{x, y}, {x + w, y}, {x, y + h}, {x + w, y}, {x + w, y + h}, {x, y + h}};
  for (const auto& v : quad) verts_.insert(verts_.end(), {v[0], v[1], s, s, colour.r, colour.g, colour.b, alpha});
}

void Text::disc(float x, float y, float radius, glm::vec3 colour, float alpha) {
  if (!texture_) return;
  const float r = radius * (DISC + 2) / DISC;
  const float s0 = float(DISC_X) / ATLAS, t0 = float(DISC_Y) / ATLAS, s1 = float(DISC_X + DISC + 2) / ATLAS, t1 = float(DISC_Y + DISC + 2) / ATLAS;
  const float quad[6][4] = {{x - r, y - r, s0, t0}, {x + r, y - r, s1, t0}, {x - r, y + r, s0, t1}, {x + r, y - r, s1, t0}, {x + r, y + r, s1, t1}, {x - r, y + r, s0, t1}};
  for (const auto& v : quad) verts_.insert(verts_.end(), {v[0], v[1], v[2], v[3], colour.r, colour.g, colour.b, alpha});
}

void Text::line(float ax, float ay, float bx, float by, float width, glm::vec3 colour, float alpha) {
  if (!texture_) return;
  const float dx = bx - ax, dy = by - ay, l = std::hypot(dx, dy);
  if (l < 1e-3f) return;
  const float nx = -dy / l * width / 2, ny = dx / l * width / 2;  // (half its width, across it)
  const float s = (ATLAS - SOLID / 2.0f) / ATLAS;
  const float quad[6][2] = {{ax + nx, ay + ny}, {bx + nx, by + ny}, {ax - nx, ay - ny}, {bx + nx, by + ny}, {bx - nx, by - ny}, {ax - nx, ay - ny}};
  for (const auto& v : quad) verts_.insert(verts_.end(), {v[0], v[1], s, s, colour.r, colour.g, colour.b, alpha});
}

void Text::write(const std::string& utf8, float x, float y, float size, glm::vec3 colour, float align, float alpha, float angle) {
  if (!texture_) return;
  const float k = size / bakedSize_;
  float total = 0;
  for (size_t i = 0; i < utf8.size();) total += glyph(nextCode(utf8, i))->advance * k;
  // turned (a road's name along it): about (x, y), the text's middle height there
  const float ox = x, oy = y, ca = std::cos(angle), sa = std::sin(angle);
  if (angle != 0) y += size * 0.35f;
  x -= total * align;
  // a shadow, then the text, as the web game's HUD
  for (int pass = 0; pass < 2; pass++) {
    const float off = pass == 0 ? std::max(1.0f, size / 14) : 0;
    const glm::vec3 c = pass == 0 ? glm::vec3(0) : colour;
    float pen = x + off;
    for (size_t i = 0; i < utf8.size();) {
      const Glyph* g = glyph(nextCode(utf8, i));
      const float x0 = pen + g->x0 * k, x1 = pen + g->x1 * k, y0 = y + off + g->y0 * k, y1 = y + off + g->y1 * k;
      const float quad[6][4] = {{x0, y0, g->s0, g->t0}, {x1, y0, g->s1, g->t0}, {x0, y1, g->s0, g->t1},
                                {x1, y0, g->s1, g->t0}, {x1, y1, g->s1, g->t1}, {x0, y1, g->s0, g->t1}};
      for (const auto& v : quad) {
        const float vx = angle == 0 ? v[0] : ox + (v[0] - ox) * ca - (v[1] - oy) * sa;
        const float vy = angle == 0 ? v[1] : oy + (v[0] - ox) * sa + (v[1] - oy) * ca;
        verts_.insert(verts_.end(), {vx, vy, v[2], v[3], c.r, c.g, c.b, alpha});
      }
      pen += g->advance * k;
    }
  }
}

void Text::end() {
  if (!texture_ || verts_.empty()) return;
  glDisable(GL_DEPTH_TEST);
  glDisable(GL_CULL_FACE);
  glEnable(GL_BLEND);
  glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
  glUseProgram(program_);
  glUniform2f(glGetUniformLocation(program_, "uScreen"), float(width_), float(height_));
  glUniform1f(glGetUniformLocation(program_, "uOnPlane"), onPlane_ ? 1.0f : 0.0f);
  glUniformMatrix4fv(glGetUniformLocation(program_, "uPlane"), 1, GL_FALSE, &plane_[0][0]);
  glUniform1i(glGetUniformLocation(program_, "uAtlas"), 0);
  glActiveTexture(GL_TEXTURE0);
  glBindTexture(GL_TEXTURE_2D, texture_);
  glBindVertexArray(vao_);
  glBindBuffer(GL_ARRAY_BUFFER, vbo_);
  glBufferData(GL_ARRAY_BUFFER, GLsizeiptr(verts_.size() * sizeof(float)), verts_.data(), GL_STREAM_DRAW);
  glDrawArrays(GL_TRIANGLES, 0, GLsizei(verts_.size() / 8));
  glBindVertexArray(0);
  glDisable(GL_BLEND);
  glEnable(GL_DEPTH_TEST);
  glEnable(GL_CULL_FACE);
}
