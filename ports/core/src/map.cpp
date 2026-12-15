#include "map.h"
#include "files.h"

#include <cstdio>
#include <fstream>
#include <sstream>
#include <vector>

#include <zlib.h>

#include "gl.h"
#include "json.hpp"

namespace {

constexpr float RANGE = 400;  // metres across, as the web game's corner map

const char* VS = R"(layout(location = 0) in vec2 aPos;  // -1 to 1 across the map's square
uniform vec4 uRect;                 // x, y, w, h in pixels from the top left
uniform vec2 uScreen;
out vec2 vLocal;
void main() {
  vLocal = aPos;
  vec2 p = uRect.xy + (aPos * 0.5 + 0.5) * uRect.zw;
  gl_Position = vec4(p.x / uScreen.x * 2.0 - 1.0, 1.0 - p.y / uScreen.y * 2.0, 0.0, 1.0);
}
)";

// the map round you, clipped to a circle with a light rim, and you as an arrow in the middle
const char* FS = R"(in vec2 vLocal;
uniform sampler2D uMap;
uniform vec2 uCentre;   // where you are, in the map image's pixels
uniform vec2 uSize;     // the image's size, pixels
uniform float uSpan;    // the image's pixels across the corner map
uniform float uHeading; // which way you face
uniform vec2 uYou;      // where you are on it, from the middle, in its units (-1 to 1 across)
uniform float uRound;   // 1: clipped to a circle; 0: the whole rectangle
uniform float uAspect;  // its height over its width
uniform float uArrow;   // the arrow's scale: its units across the map over the arrow's own (it's ~14 px on screen)
out vec4 outColour;
float side(vec2 p, vec2 a, vec2 b) { return (p.x - b.x) * (a.y - b.y) - (a.x - b.x) * (p.y - b.y); }
bool within(vec2 p, vec2 a, vec2 b, vec2 c) {
  float d1 = side(p, a, b), d2 = side(p, b, c), d3 = side(p, c, a);
  return !((d1 < 0.0 || d2 < 0.0 || d3 < 0.0) && (d1 > 0.0 || d2 > 0.0 || d3 > 0.0));
}
void main() {
  float r = length(vLocal);
  if (uRound > 0.5 && r > 1.0) discard;
  vec2 px = uCentre + vec2(vLocal.x, vLocal.y * uAspect) * uSpan * 0.5;
  vec3 c = (px.x < 0.0 || px.y < 0.0 || px.x > uSize.x || px.y > uSize.y) ? vec3(0.184, 0.29, 0.165) : texture(uMap, px / uSize).rgb;
  // you: an arrow pointing the way you face (north up), white with a dark edge
  float s = sin(uHeading), co = cos(uHeading);
  vec2 l = vec2(vLocal.x - uYou.x, (vLocal.y - uYou.y) * uAspect);
  vec2 q = vec2(co * l.x - s * l.y, s * l.x + co * l.y) * uArrow;
  vec2 a = vec2(0.0, -1.0), b = vec2(0.7, 0.8), d = vec2(-0.7, 0.8);
  bool inside = within(q, a, b, d);
  bool edge = !inside && within(q * 0.8, a, b, d);
  if (inside) c = vec3(1.0);
  else if (edge) c = vec3(0.1);
  // the rim
  if (uRound > 0.5 && r > 0.97) c = mix(c, vec3(1.0), 0.6);
  outColour = vec4(c, 1.0);
}
)";

unsigned compile(unsigned kind, const char* src) {
  unsigned s = glCreateShader(kind);
  const char* parts[2] = {shaderHeader(), src};
  glShaderSource(s, 2, parts, nullptr);
  glCompileShader(s);
  return s;
}

std::string readAll(const std::string& path) {
  std::ifstream f(filePath(path), std::ios::binary);
  std::stringstream ss;
  ss << f.rdbuf();
  return ss.str();
}

}  // namespace

MapView::MapView(const std::string& dir) {
  const std::string text = readAll(dir + "map.json");
  if (text.empty()) return;
  const nlohmann::json j = nlohmann::json::parse(text);
  w_ = j["width"].get<int>();
  h_ = j["height"].get<int>();
  scale_ = j["scale"].get<float>();
  x0_ = j["x0"].get<float>();
  z0_ = j["z0"].get<float>();
  const std::string z = readAll(dir + j["file"].get<std::string>());
  std::vector<unsigned char> img(size_t(w_) * h_ * 3);
  uLongf len = uLongf(img.size());
  if (uncompress(img.data(), &len, reinterpret_cast<const Bytef*>(z.data()), uLong(z.size())) != Z_OK || len != img.size()) {
    std::printf("map: can't read %s\n", (dir + "map.bin").c_str());
    return;
  }
  glGenTextures(1, &texture_);
  glBindTexture(GL_TEXTURE_2D, texture_);
  glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
  glTexImage2D(GL_TEXTURE_2D, 0, GL_RGB8, w_, h_, 0, GL_RGB, GL_UNSIGNED_BYTE, img.data());
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  program_ = glCreateProgram();
  glAttachShader(program_, compile(GL_VERTEX_SHADER, VS));
  glAttachShader(program_, compile(GL_FRAGMENT_SHADER, FS));
  glLinkProgram(program_);
  const float quad[12] = {-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1};
  glGenVertexArrays(1, &vao_);
  glBindVertexArray(vao_);
  glGenBuffers(1, &vbo_);
  glBindBuffer(GL_ARRAY_BUFFER, vbo_);
  glBufferData(GL_ARRAY_BUFFER, sizeof(quad), quad, GL_STATIC_DRAW);
  glEnableVertexAttribArray(0);
  glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 0, nullptr);
  glBindVertexArray(0);
  std::printf("map: %d x %d\n", w_, h_);
}

MapView::~MapView() {
  if (texture_) glDeleteTextures(1, &texture_);
  if (vbo_) glDeleteBuffers(1, &vbo_);
  if (vao_) glDeleteVertexArrays(1, &vao_);
  if (program_) glDeleteProgram(program_);
}

void MapView::draw(int width, int height, float right, float top, float size, float x, float z, float heading) {
  drawRect(width, height, width - right - size, top, size, size, true, x, z, RANGE, x, z, heading);
}

void MapView::drawRect(int width, int height, float x0, float y0, float w, float h, bool round, float cx, float cz, float range, float mx, float mz, float heading) {
  if (!texture_) return;
  glDisable(GL_DEPTH_TEST);
  glDisable(GL_CULL_FACE);
  glUseProgram(program_);
  glUniform4f(glGetUniformLocation(program_, "uRect"), x0, y0, w, h);
  glUniform2f(glGetUniformLocation(program_, "uScreen"), float(width), float(height));
  glUniform2f(glGetUniformLocation(program_, "uCentre"), (cx - x0_) * scale_, (cz - z0_) * scale_);
  glUniform2f(glGetUniformLocation(program_, "uSize"), float(w_), float(h_));
  glUniform1f(glGetUniformLocation(program_, "uSpan"), range * scale_);
  glUniform1f(glGetUniformLocation(program_, "uHeading"), heading);
  glUniform2f(glGetUniformLocation(program_, "uYou"), (mx - cx) / (range / 2), (mz - cz) / (range / 2 * h / w));
  glUniform1f(glGetUniformLocation(program_, "uRound"), round ? 1.0f : 0.0f);
  glUniform1f(glGetUniformLocation(program_, "uAspect"), h / w);
  // the arrow the same size on screen whatever the map's size (about 14 px at 720 high): on the large map it
  // was a fraction of the map, and huge
  glUniform1f(glGetUniformLocation(program_, "uArrow"), (w / 2) / (14.0f * float(height) / 720.0f));
  glUniform1i(glGetUniformLocation(program_, "uMap"), 0);
  glActiveTexture(GL_TEXTURE0);
  glBindTexture(GL_TEXTURE_2D, texture_);
  glBindVertexArray(vao_);
  glDrawArrays(GL_TRIANGLES, 0, 6);
  glBindVertexArray(0);
  glEnable(GL_DEPTH_TEST);
  glEnable(GL_CULL_FACE);
}
