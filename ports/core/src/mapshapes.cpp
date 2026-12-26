#include "mapshapes.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <fstream>
#include <sstream>

#include <zlib.h>

#include "files.h"
#include "gl.h"
#include "json.hpp"

namespace {

constexpr int HELD = 220;        // cells kept read, at most
constexpr double READ_MS = 4;    // time a draw spends reading them (at least one): the rest come in the next
constexpr int SAMPLES = 4;       // the edges smoothed

int64_t key(int cx, int cz) { return (int64_t(cx) << 32) ^ int64_t(uint32_t(cz)); }

const char* FILL_VS = R"(layout(location = 0) in vec2 aPos;
uniform vec2 uMid;    // the cell's middle from the map's, metres
uniform float uStep;  // metres to a step of the cell's corners
uniform vec2 uHalf;   // the map's half width and height, metres
void main() { gl_Position = vec4((uMid + aPos * uStep) / uHalf, 0.0, 1.0); }
)";
const char* FILL_FS = R"(uniform vec3 uColour;
out vec4 outColour;
void main() { outColour = vec4(uColour, 1.0); }
)";

// a line as a box round it, and in the box what's within its width of it: its ends and joins round
const char* LINE_VS = R"(layout(location = 0) in vec4 aLine;
layout(location = 1) in float aWidth;  // 1/16 m
uniform vec2 uMid;
uniform float uStep;
uniform vec2 uHalf;
uniform float uLeast;  // half the narrowest it's drawn, metres
uniform float uMore;   // and drawn this much wider, each side (its casing)
uniform float uPixel;  // metres to a pixel
out vec2 vAt;
flat out float vLong;
flat out float vWide;
void main() {
  vec2 a = uMid + aLine.xy * uStep, b = uMid + aLine.zw * uStep;
  vLong = length(b - a);
  vec2 along = vLong > 0.0 ? (b - a) / vLong : vec2(1.0, 0.0);
  vWide = max(aWidth / 32.0, uLeast) + uMore;
  float pad = vWide + uPixel;
  int k = gl_VertexID;
  vAt = vec2(k == 1 || k == 3 || k == 4 ? vLong + pad : -pad, k == 2 || k == 4 || k == 5 ? pad : -pad);
  gl_Position = vec4((a + along * vAt.x + vec2(-along.y, along.x) * vAt.y) / uHalf, 0.0, 1.0);
}
)";
const char* LINE_FS = R"(in vec2 vAt;
flat in float vLong;
flat in float vWide;
uniform vec3 uColour;
uniform float uPixel;
out vec4 outColour;
void main() {
  float d = length(vec2(vAt.x - clamp(vAt.x, 0.0, vLong), vAt.y));
  float cover = clamp((vWide - d) / uPixel + 0.5, 0.0, 1.0);
  if (cover <= 0.0) discard;
  outColour = vec4(uColour, cover);
}
)";

// the picture, over the whole of it
const char* PICTURE_VS = R"(uniform vec2 uFrom;
uniform vec2 uSpan;
out vec2 vUv;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vUv = uFrom + (p * 0.5 + 0.5) * uSpan;
  gl_Position = vec4(p, 0.0, 1.0);
}
)";
const char* PICTURE_FS = R"(in vec2 vUv;
uniform sampler2D uMap;
out vec4 outColour;
void main() { outColour = vec4(texture(uMap, vUv).rgb, 1.0); }
)";

unsigned program(const char* vs, const char* fs) {
  const unsigned p = glCreateProgram();
  for (const auto& [kind, src] : {std::pair<unsigned, const char*>{GL_VERTEX_SHADER, vs}, {GL_FRAGMENT_SHADER, fs}}) {
    const unsigned s = glCreateShader(kind);
    const char* parts[2] = {shaderHeader(), src};
    glShaderSource(s, 2, parts, nullptr);
    glCompileShader(s);
    int ok = 0;
    glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
    if (!ok) {
      char why[512];
      glGetShaderInfoLog(s, sizeof why, nullptr, why);
      std::printf("map: a shader won't compile: %s\n", why);
    }
    glAttachShader(p, s);
    glDeleteShader(s);
  }
  glLinkProgram(p);
  return p;
}

}  // namespace

MapShapes::MapShapes(const std::vector<Pack::Place>& worlds) {
  size_t cells = 0;
  for (const Pack::Place& world : worlds) {
    std::ifstream f(filePath(world.dir + "map-shapes.json"), std::ios::binary);
    if (!f) continue;
    std::stringstream text;
    text << f.rdbuf();
    const nlohmann::json j = nlohmann::json::parse(text.str(), nullptr, false);
    if (j.is_discarded()) continue;
    std::FILE* file = openFile(world.dir + j.value("file", "map-shapes.bin"), "rb");
    if (!file) continue;
    files_.push_back(file);
    size_t at = 0;
    for (const auto& l : j["levels"]) {
      if (at == levels_.size()) levels_.push_back({l["cell"].get<float>(), l["to"].get<float>(), {}});
      Level& level = levels_[at++];
      const int ox = int(std::lround(world.x / level.cell)), oz = int(std::lround(world.z / level.cell));
      // (its cells must be this one's, moved whole)
      if (l["cell"].get<float>() != level.cell || float(ox) * level.cell != world.x || float(oz) * level.cell != world.z) continue;
      for (const auto& c : l["cells"]) {
        Entry e;
        e.file = file;
        e.cx = c[0].get<int>() + ox;
        e.cz = c[1].get<int>() + oz;
        e.at = c[2].get<uint64_t>();
        e.size = c[3].get<uint32_t>();
        e.raw = c[4].get<uint32_t>();
        level.cells.emplace(key(e.cx, e.cz), e);
        cells++;
      }
    }
  }
  if (files_.empty()) return;
  fill_ = program(FILL_VS, FILL_FS);
  line_ = program(LINE_VS, LINE_FS);
  picture_ = program(PICTURE_VS, PICTURE_FS);
  glGenVertexArrays(1, &empty_);
  std::printf("map: %zu cells in shapes\n", cells);
}

MapShapes::~MapShapes() {
  for (Level& l : levels_)
    for (auto& [k, e] : l.cells) letGo(e);
  for (Target& t : targets_)
    if (t.texture) size(t, 0, 0);
  for (unsigned p : {fill_, line_, picture_})
    if (p) glDeleteProgram(p);
  if (empty_) glDeleteVertexArrays(1, &empty_);
  for (std::FILE* f : files_) std::fclose(f);
}

void MapShapes::letGo(Entry& e) {
  if (!e.vbo) return;
  glDeleteBuffers(1, &e.vbo);
  glDeleteVertexArrays(1, &e.fills);
  glDeleteVertexArrays(1, &e.lines);
  e.vbo = e.fills = e.lines = 0;
  std::vector<int16_t>().swap(e.woods);
  std::vector<int16_t>().swap(e.bare);
  held_--;
}

// The same woodland triangles as the corner map. Never read a cell for wildlife.
bool MapShapes::wooded(float x, float z, bool bare) const {
  if (levels_.empty()) return false;
  const Level& l = levels_.front();
  const int cx = int(std::floor(x/l.cell)), cz = int(std::floor(z/l.cell));
  const float u = (x/l.cell - cx - 0.5f)*16384, v = (z/l.cell - cz - 0.5f)*16384;
  const auto [first, end] = l.cells.equal_range(key(cx,cz));
  for (auto it=first; it!=end; ++it) {
    const auto& pts = bare ? it->second.bare : it->second.woods;
    for (size_t i=0; i+5<pts.size(); i+=6) {
      const auto edge = [&](size_t a, size_t b) {
        return (pts[b]-pts[a])*(v-pts[a+1]) - (pts[b+1]-pts[a+1])*(u-pts[a]);
      };
      const float a=edge(i,i+2), b=edge(i+2,i+4), c=edge(i+4,i);
      if ((a>0 && b>0 && c>0) || (a<0 && b<0 && c<0)) return true;
    }
  }
  return false;
}

void MapShapes::read(Entry& e) {
  std::vector<uint8_t> z(e.size), b(e.raw);
#ifdef _WIN32
  _fseeki64(e.file, int64_t(e.at), SEEK_SET);
#else
  fseeko(e.file, off_t(e.at), SEEK_SET);
#endif
  uLongf len = e.raw;
  const uint32_t head = (FILLS + LINES) * 4;
  bool good = std::fread(z.data(), 1, z.size(), e.file) == z.size() && uncompress(b.data(), &len, z.data(), uLong(z.size())) == Z_OK && len == e.raw && e.raw >= head;
  // (its counts come to its size, or it's damaged: nothing of it is drawn)
  if (good) {
    const uint32_t* n = reinterpret_cast<const uint32_t*>(b.data());
    for (int k = 0; k < FILLS; k++) e.fillAt[k + 1] = e.fillAt[k] + n[k];
    for (int k = 0; k < LINES; k++) e.lineAt[k + 1] = e.lineAt[k] + n[FILLS + k];
    e.linesFrom = e.fillAt[FILLS] * 4;
    good = uint64_t(head) + uint64_t(e.fillAt[FILLS]) * 4 + uint64_t(e.lineAt[LINES]) * 12 == e.raw;
  }
  if (!good) {
    std::printf("map: a cell of map-shapes.bin can't be read (%d, %d)\n", e.cx, e.cz);
    std::fill(std::begin(e.fillAt), std::end(e.fillAt), 0u);
    std::fill(std::begin(e.lineAt), std::end(e.lineAt), 0u);
  }
  if (good) {
    const auto* vertices = reinterpret_cast<const int16_t*>(b.data() + head);
    // Exclude sand, water and airfield pavement from nearby grass.
    if (e.fillAt[3] <= e.fillAt[6] && e.fillAt[6] <= e.fillAt[FILLS])
      e.bare.assign(vertices + 2 * e.fillAt[3], vertices + 2 * e.fillAt[6]);
    // FILLS.woods (mapVector.ts), quantised pairs of coordinates.
    if (e.fillAt[2] <= e.fillAt[3] && e.fillAt[3] <= e.fillAt[FILLS])
      e.woods.assign(vertices + 2 * e.fillAt[2], vertices + 2 * e.fillAt[3]);
  }
  glGenBuffers(1, &e.vbo);
  glBindBuffer(GL_ARRAY_BUFFER, e.vbo);
  glBufferData(GL_ARRAY_BUFFER, good ? e.raw - head : 4, b.data() + (good ? head : 0), GL_STATIC_DRAW);
  glGenVertexArrays(1, &e.fills);
  glBindVertexArray(e.fills);
  glEnableVertexAttribArray(0);
  glVertexAttribPointer(0, 2, GL_SHORT, GL_FALSE, 4, nullptr);
  glGenVertexArrays(1, &e.lines);
  glBindVertexArray(e.lines);
  glEnableVertexAttribArray(0);
  glEnableVertexAttribArray(1);
  glVertexAttribDivisor(0, 1);
  glVertexAttribDivisor(1, 1);
  glBindVertexArray(0);
  held_++;
}

void MapShapes::size(Target& t, int w, int h) {
  if (t.w == w && t.h == h) return;
  if (t.texture) {
    glDeleteFramebuffers(1, &t.drawn);
    glDeleteFramebuffers(1, &t.resolved);
    glDeleteRenderbuffers(1, &t.colour);
    glDeleteTextures(1, &t.texture);
  }
  t = Target{};
  if (!w || !h) return;
  t.w = w;
  t.h = h;
  glGenRenderbuffers(1, &t.colour);
  glBindRenderbuffer(GL_RENDERBUFFER, t.colour);
  glRenderbufferStorageMultisample(GL_RENDERBUFFER, SAMPLES, GL_RGBA8, w, h);
  glGenFramebuffers(1, &t.drawn);
  glBindFramebuffer(GL_FRAMEBUFFER, t.drawn);
  glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_RENDERBUFFER, t.colour);
  glGenTextures(1, &t.texture);
  glBindTexture(GL_TEXTURE_2D, t.texture);
  glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, nullptr);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  glGenFramebuffers(1, &t.resolved);
  glBindFramebuffer(GL_FRAMEBUFFER, t.resolved);
  glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, t.texture, 0);
}

unsigned MapShapes::draw(int target, float cx, float cz, float range, int w, int h, float s, const MapPicture& under) {
  if (files_.empty() || w < 1 || h < 1) return 0;
  Level* level = nullptr;
  for (Level& l : levels_)
    if (!level && range <= l.to) level = &l;
  if (!level) return 0;
  Target& t = targets_[target];
  if (t.whole && t.w == w && t.h == h && t.cx == cx && t.cz == cz && t.range == range) return t.texture;

  int before = 0, view[4];
  glGetIntegerv(GL_FRAMEBUFFER_BINDING, &before);
  glGetIntegerv(GL_VIEWPORT, view);
  draws_++;
  size(t, w, h);
  const float pixel = range / float(w), halfW = range / 2, halfH = pixel * float(h) / 2;
  t.cx = cx;
  t.cz = cz;
  t.range = range;
  t.whole = true;

  // the cells in it, those not read yet from the middle out, for as long as there is
  std::vector<Entry*> cells, missing;
  const float reach = 32;  // (a road's half width past its cell)
  for (int z = int(std::floor((cz - halfH - reach) / level->cell)); z <= int(std::floor((cz + halfH + reach) / level->cell)); z++)
    for (int x = int(std::floor((cx - halfW - reach) / level->cell)); x <= int(std::floor((cx + halfW + reach) / level->cell)); x++) {
      const auto [from, to] = level->cells.equal_range(key(x, z));
      for (auto it = from; it != to; ++it) {
        it->second.used = draws_;
        (it->second.vbo ? cells : missing).push_back(&it->second);
      }
    }
  const auto away = [&](const Entry* e) { return std::hypot((float(e->cx) + 0.5f) * level->cell - cx, (float(e->cz) + 0.5f) * level->cell - cz); };
  std::sort(missing.begin(), missing.end(), [&](const Entry* a, const Entry* b) { return away(a) < away(b); });
  const auto t0 = std::chrono::steady_clock::now();
  for (Entry* e : missing) {
    if (std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count() > READ_MS) {
      t.whole = false;
      break;
    }
    read(*e);
    cells.push_back(e);
  }
  if (held_ > HELD) {
    std::vector<Entry*> old;
    for (Level& l : levels_)
      for (auto& [k, e] : l.cells)
        if (e.vbo && e.used != draws_) old.push_back(&e);
    std::sort(old.begin(), old.end(), [](const Entry* a, const Entry* b) { return a->used < b->used; });
    for (size_t k = 0; k < old.size() && held_ > HELD * 3 / 4; k++) letGo(*old[k]);
  }

  glBindFramebuffer(GL_FRAMEBUFFER, t.drawn);
  glViewport(0, 0, w, h);
  glDisable(GL_DEPTH_TEST);
  glDisable(GL_CULL_FACE);
  glDisable(GL_BLEND);
  glUseProgram(picture_);
  glUniform2f(glGetUniformLocation(picture_, "uFrom"), (cx - halfW - under.x0) * under.scale / float(under.w), (cz - halfH - under.z0) * under.scale / float(under.h));
  glUniform2f(glGetUniformLocation(picture_, "uSpan"), range * under.scale / float(under.w), 2 * halfH * under.scale / float(under.h));
  glUniform1i(glGetUniformLocation(picture_, "uMap"), 0);
  glActiveTexture(GL_TEXTURE0);
  glBindTexture(GL_TEXTURE_2D, under.texture);
  glBindVertexArray(empty_);
  glDrawArrays(GL_TRIANGLES, 0, 3);

  glEnable(GL_BLEND);
  glBlendFuncSeparate(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA, GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
  const float step = level->cell / 16384;
  const auto colour = [](unsigned p, int hex) { glUniform3f(glGetUniformLocation(p, "uColour"), float(hex >> 16 & 255) / 255, float(hex >> 8 & 255) / 255, float(hex & 255) / 255); };
  const auto middle = [&](unsigned p, const Entry* e) { glUniform2f(glGetUniformLocation(p, "uMid"), (float(e->cx) + 0.5f) * level->cell - cx, (float(e->cz) + 0.5f) * level->cell - cz); };
  for (unsigned p : {fill_, line_}) {
    glUseProgram(p);
    glUniform1f(glGetUniformLocation(p, "uStep"), step);
    glUniform2f(glGetUniformLocation(p, "uHalf"), halfW, halfH);
  }
  glUniform1f(glGetUniformLocation(line_, "uPixel"), pixel);
  const auto fills = [&](int layer, int hex) {
    glUseProgram(fill_);
    colour(fill_, hex);
    for (const Entry* e : cells) {
      const uint32_t n = e->fillAt[layer + 1] - e->fillAt[layer];
      if (!n) continue;
      middle(fill_, e);
      glBindVertexArray(e->fills);
      glDrawArrays(GL_TRIANGLES, int(e->fillAt[layer]), int(n));
    }
  };
  // `least` and `more` in pixels of a screen 720 high: the narrowest a line's drawn, and how much wider each side
  const auto lines = [&](int layer, int hex, float least, float more = 0) {
    glUseProgram(line_);
    colour(line_, hex);
    glUniform1f(glGetUniformLocation(line_, "uLeast"), least * s * pixel / 2);
    glUniform1f(glGetUniformLocation(line_, "uMore"), more * s * pixel);
    for (const Entry* e : cells) {
      const uint32_t n = e->lineAt[layer + 1] - e->lineAt[layer];
      if (!n) continue;
      middle(line_, e);
      glBindVertexArray(e->lines);
      glBindBuffer(GL_ARRAY_BUFFER, e->vbo);
      const size_t from = e->linesFrom + size_t(e->lineAt[layer]) * 12;
      glVertexAttribPointer(0, 4, GL_SHORT, GL_FALSE, 12, reinterpret_cast<const void*>(from));
      glVertexAttribPointer(1, 1, GL_UNSIGNED_SHORT, GL_FALSE, 12, reinterpret_cast<const void*>(from + 8));
      glDrawArraysInstanced(GL_TRIANGLES, 0, 6, int(n));
    }
  };
  // the web game's colours (MAP_STYLE, minimap.ts), with the woods and the sands of the ground as it's drawn, and
  // the roads for cars edged. The layers' numbers: mapVector.ts's FILLS and LINES
  const bool near = level == &levels_.front();
  const float across = pixel * s;  // metres to a pixel of a screen 720 high
  fills(0, 0x3f5a35);
  fills(2, 0x33502f);
  fills(3, 0xb9ac7f);
  fills(1, 0x3d6a8a);
  lines(0, 0xe4d8b0, 1.5f);
  fills(4, 0x3d6a8a);
  fills(5, 0x6b6e72);
  lines(1, 0x6b6e72, 3);
  if (!near) fills(6, 0x6d7262);
  if (near ? across < 6 : across < 24) lines(2, 0xb9ad8a, near ? 1.2f : 0.9f);
  lines(3, 0x2b3328, near ? 2 : 1.8f, 0.8f);
  lines(3, 0xd9d6cf, near ? 2 : 1.8f);
  lines(4, 0x2a2a2a, 1.6f);
  if (near) fills(6, 0x958f85);
  if (near && across < 3.2f) lines(5, 0x5e5a52, across < 1.6f ? 0.8f : 0.5f);

  glBindFramebuffer(GL_READ_FRAMEBUFFER, t.drawn);
  glBindFramebuffer(GL_DRAW_FRAMEBUFFER, t.resolved);
  glBlitFramebuffer(0, 0, w, h, 0, 0, w, h, GL_COLOR_BUFFER_BIT, GL_NEAREST);
  glBindVertexArray(0);
  glDisable(GL_BLEND);
  glBindFramebuffer(GL_FRAMEBUFFER, unsigned(before));
  glViewport(view[0], view[1], view[2], view[3]);
  return t.texture;
}
