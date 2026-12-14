#include "render.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <stdexcept>
#include <string>

#include <glm/gtc/type_ptr.hpp>

#include "gl.h"

glm::vec3 rgb(uint32_t hex) {
  // sRGB hex to linear, as the shader lights in linear and writes sRGB
  auto lin = [](float c) { return c <= 0.04045f ? c / 12.92f : std::pow((c + 0.055f) / 1.055f, 2.4f); };
  return {lin(((hex >> 16) & 255) / 255.0f), lin(((hex >> 8) & 255) / 255.0f), lin((hex & 255) / 255.0f)};
}

void Geometry::add(const Geometry& o) {
  const uint32_t base = uint32_t(v.size());
  v.insert(v.end(), o.v.begin(), o.v.end());
  for (uint32_t k : o.i) i.push_back(base + k);
}

void Mesh::upload(const Geometry& g) {
  free();
  if (g.empty()) return;
  lo = hi = glm::vec3(g.v[0].x, g.v[0].y, g.v[0].z);
  for (const auto& p : g.v) {
    lo = glm::min(lo, glm::vec3(p.x, p.y, p.z));
    hi = glm::max(hi, glm::vec3(p.x, p.y, p.z));
  }
  glGenVertexArrays(1, &vao);
  glBindVertexArray(vao);
  glGenBuffers(1, &vbo);
  glBindBuffer(GL_ARRAY_BUFFER, vbo);
  glBufferData(GL_ARRAY_BUFFER, GLsizeiptr(g.v.size() * sizeof(Vertex)), g.v.data(), GL_STATIC_DRAW);
  glGenBuffers(1, &ibo);
  glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, ibo);
  glBufferData(GL_ELEMENT_ARRAY_BUFFER, GLsizeiptr(g.i.size() * sizeof(uint32_t)), g.i.data(), GL_STATIC_DRAW);
  lods = g.lods;
  gridStep = g.gridStep;
  for (int a = 0; a < 3; a++) {
    glEnableVertexAttribArray(a);
    glVertexAttribPointer(a, 3, GL_FLOAT, GL_FALSE, sizeof(Vertex), reinterpret_cast<void*>(uintptr_t(a * 12)));
  }
  glEnableVertexAttribArray(3);
  glVertexAttribPointer(3, 1, GL_FLOAT, GL_FALSE, sizeof(Vertex), reinterpret_cast<void*>(uintptr_t(36)));
  glBindVertexArray(0);
  count = g.lods.empty() ? int(g.i.size()) : g.lods[0].first;  // the full detail (the coarser versions follow it)
}

void Mesh::free() {
  if (vao) glDeleteVertexArrays(1, &vao);
  if (vbo) glDeleteBuffers(1, &vbo);
  if (ibo) glDeleteBuffers(1, &ibo);
  vao = vbo = ibo = 0;
  count = 0;
}

namespace {

// one vertex shader for single meshes and for instanced plants (INSTANCED: a matrix and colour each)
const char* VS = R"(
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColour;
layout(location = 3) in float aGlow;
#ifdef INSTANCED
layout(location = 4) in vec4 aM0;
layout(location = 5) in vec4 aM1;
layout(location = 6) in vec4 aM2;
layout(location = 7) in vec4 aM3;
layout(location = 8) in vec3 aTint;
#endif
uniform mat4 uViewProj;
uniform mat4 uModel;
out vec3 vNormal;
out vec3 vColour;
out vec3 vWorld;
out float vGlow;
void main() {
#ifdef INSTANCED
  mat4 m = uModel * mat4(aM0, aM1, aM2, aM3);
  vColour = aColour * aTint;
#else
  mat4 m = uModel;
  vColour = aColour;
#endif
  vec4 w = m * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vNormal = mat3(m) * aNormal;
  vGlow = aGlow;
  gl_Position = uViewProj * w;
}
)";

const char* FS = R"(
in vec3 vNormal;
in vec3 vColour;
in vec3 vWorld;
in float vGlow;
uniform vec3 uSun;
uniform vec3 uSky;
uniform vec3 uEye;
uniform vec3 uFog;    // the fog: extinction at sea level, its scale height, the sea level
uniform vec3 uLight;  // the sun's strength, the ambient, and the night (0 day to 1 night)
uniform vec2 uMat;    // the material: its opacity, and 1 if unlit (as three.js's MeshBasicMaterial: flames, smoke)
out vec4 outColour;
void main() {
  vec3 n = normalize(vNormal);
  float sun = max(dot(n, uSun), 0.0) * uLight.x * 0.45;
  float skyLight = (0.5 + 0.5 * n.y) * uLight.y;
  vec3 lit = vColour * (vec3(1.0, 0.96, 0.88) * sun + uSky * skyLight * 0.9 + vec3(0.03));
  // lit windows after dark
  lit += vGlow * uLight.z * vec3(1.0, 0.72, 0.38) * 0.9;
  if (uMat.y > 0.5) lit = vColour;
  // haze and fog as the air makes them (world/fog.ts): thicker low down, exponential with distance
  float fog = fogAmount(uFog.x, uFog.y, length(vWorld - uEye), uEye.y - uFog.z, vWorld.y - uFog.z);
  vec3 c = mix(lit, uSky, fog);
  outColour = vec4(pow(c, vec3(1.0 / 2.2)), uMat.x);
}
)";

unsigned compile(unsigned kind, const char* src, bool instanced = false) {
  unsigned s = glCreateShader(kind);
  const char* parts[2] = {instanced ? "#version 300 es\nprecision highp float;\n#define INSTANCED 1\n" : "#version 300 es\nprecision highp float;\n", src};
  glShaderSource(s, 2, parts, nullptr);
  glCompileShader(s);
  int ok = 0;
  glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
  if (!ok) {
    char log[1024];
    glGetShaderInfoLog(s, sizeof log, nullptr, log);
    throw std::runtime_error(std::string("shader: ") + log);
  }
  return s;
}

}  // namespace

Renderer::Renderer(const std::string& fogGlsl) {
  const std::string fs = fogGlsl + FS;
  auto make = [&fs](bool instanced) {
    Program p;
    p.id = glCreateProgram();
    glAttachShader(p.id, compile(GL_VERTEX_SHADER, VS, instanced));
    glAttachShader(p.id, compile(GL_FRAGMENT_SHADER, fs.c_str()));
    glLinkProgram(p.id);
    int ok = 0;
    glGetProgramiv(p.id, GL_LINK_STATUS, &ok);
    if (!ok) throw std::runtime_error("shader program didn't link");
    p.viewProj = glGetUniformLocation(p.id, "uViewProj");
    p.model = glGetUniformLocation(p.id, "uModel");
    p.sun = glGetUniformLocation(p.id, "uSun");
    p.sky = glGetUniformLocation(p.id, "uSky");
    p.eye = glGetUniformLocation(p.id, "uEye");
    p.fog = glGetUniformLocation(p.id, "uFog");
    p.light = glGetUniformLocation(p.id, "uLight");
    p.mat = glGetUniformLocation(p.id, "uMat");
    glUseProgram(p.id);
    glUniform2f(p.mat, 1.0f, 0.0f);  // opaque and lit, unless a draw says otherwise
    return p;
  };
  plain_ = make(false);
  instanced_ = make(true);
}

void Renderer::use(const Program& p) {
  glUseProgram(p.id);
  glUniformMatrix4fv(p.viewProj, 1, GL_FALSE, glm::value_ptr(frame_.viewProj));
  glUniform3fv(p.sun, 1, glm::value_ptr(frame_.sunDir));
  glUniform3fv(p.sky, 1, glm::value_ptr(frame_.sky));
  glUniform3fv(p.eye, 1, glm::value_ptr(frame_.eye));
  glUniform3f(p.fog, frame_.fogBeta, frame_.fogHeight, frame_.seaLevel);
  glUniform3f(p.light, frame_.sun, frame_.ambient, frame_.night);
}

void Renderer::begin(const Frame& f, int width, int height) {
  draws = 0;
  triangles = 0;
  frame_ = f;
  glViewport(0, 0, width, height);
  // the sky: in linear, written through the same gamma as everything else
  const glm::vec3 s = glm::pow(f.sky, glm::vec3(1 / 2.2f));
  glClearColor(s.r, s.g, s.b, 1);
  glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
  glEnable(GL_DEPTH_TEST);
  glEnable(GL_CULL_FACE);
  glCullFace(GL_BACK);
  glFrontFace(GL_CCW);
  use(plain_);
}

void Renderer::draw(const Mesh& m, const glm::mat4& model, bool offset, int lod) {
  if (!m.ready()) return;
  if (offset) {
    glEnable(GL_POLYGON_OFFSET_FILL);
    glPolygonOffset(4, 4);
  }
  glUniformMatrix4fv(plain_.model, 1, GL_FALSE, glm::value_ptr(model));
  glBindVertexArray(m.vao);
  const bool coarse = lod > 0 && lod <= int(m.lods.size());
  const int n = coarse ? m.lods[size_t(lod - 1)].second : m.count;
  glDrawElements(GL_TRIANGLES, n, GL_UNSIGNED_INT, reinterpret_cast<void*>(uintptr_t(coarse ? m.lods[size_t(lod - 1)].first : 0) * 4));
  draws++;
  triangles += n / 3;
  if (offset) glDisable(GL_POLYGON_OFFSET_FILL);
}

void Instanced::upload(const Mesh& s, const std::vector<float>& matrices, const std::vector<float>& colours) {
  free();
  // as many as there are both a matrix and a colour for; nothing at all if the shape isn't there
  count = int(std::min(colours.size() / 3, matrices.size() / 16));
  if (!count || !s.ready()) {
    count = 0;
    return;
  }
  shape = s;
  lo = glm::vec3(1e9f);
  hi = glm::vec3(-1e9f);
  for (int k = 0; k < count; k++) {
    const glm::vec3 at(matrices[k * 16 + 12], matrices[k * 16 + 13], matrices[k * 16 + 14]);
    lo = glm::min(lo, at - glm::vec3(10, 0, 10));
    hi = glm::max(hi, at + glm::vec3(10, 30, 10));
  }
  // per instance: 16 floats of matrix then 3 of colour
  std::vector<float> data(size_t(count) * 19);
  for (int k = 0; k < count; k++) {
    std::copy(&matrices[k * 16], &matrices[k * 16] + 16, &data[size_t(k) * 19]);
    std::copy(&colours[k * 3], &colours[k * 3] + 3, &data[size_t(k) * 19 + 16]);
  }
  glGenVertexArrays(1, &vao);
  glBindVertexArray(vao);
  glBindBuffer(GL_ARRAY_BUFFER, shape.vbo);
  for (int a = 0; a < 3; a++) {
    glEnableVertexAttribArray(a);
    glVertexAttribPointer(a, 3, GL_FLOAT, GL_FALSE, sizeof(Vertex), reinterpret_cast<void*>(uintptr_t(a * 12)));
  }
  glEnableVertexAttribArray(3);
  glVertexAttribPointer(3, 1, GL_FLOAT, GL_FALSE, sizeof(Vertex), reinterpret_cast<void*>(uintptr_t(36)));
  glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, shape.ibo);
  glGenBuffers(1, &instances);
  glBindBuffer(GL_ARRAY_BUFFER, instances);
  glBufferData(GL_ARRAY_BUFFER, GLsizeiptr(data.size() * sizeof(float)), data.data(), GL_STATIC_DRAW);
  for (int c = 0; c < 5; c++) {
    glEnableVertexAttribArray(4 + c);
    glVertexAttribPointer(4 + c, c < 4 ? 4 : 3, GL_FLOAT, GL_FALSE, 19 * sizeof(float), reinterpret_cast<void*>(uintptr_t(c * 16)));
    glVertexAttribDivisor(4 + c, 1);
  }
  glBindVertexArray(0);
}

void Instanced::update(const Mesh& s, const std::vector<float>& matrices, const std::vector<float>& colours) {
  if (!vao) return upload(s, matrices, colours);
  count = int(std::min(colours.size() / 3, matrices.size() / 16));
  std::vector<float> data(size_t(count) * 19);
  for (int k = 0; k < count; k++) {
    std::copy(&matrices[k * 16], &matrices[k * 16] + 16, &data[size_t(k) * 19]);
    std::copy(&colours[k * 3], &colours[k * 3] + 3, &data[size_t(k) * 19 + 16]);
  }
  glBindBuffer(GL_ARRAY_BUFFER, instances);
  glBufferData(GL_ARRAY_BUFFER, GLsizeiptr(data.size() * sizeof(float)), data.data(), GL_STREAM_DRAW);
}

void Instanced::free() {
  if (instances) glDeleteBuffers(1, &instances);
  if (vao) glDeleteVertexArrays(1, &vao);
  instances = vao = 0;
  count = 0;
}

void Renderer::draw(const Instanced& m, const glm::mat4& model, float alpha, bool unlit) {
  if (!m.count || alpha <= 0) return;
  use(instanced_);
  glUniformMatrix4fv(instanced_.model, 1, GL_FALSE, glm::value_ptr(model));
  const bool see = alpha < 1;
  if (see || unlit) glUniform2f(instanced_.mat, alpha, unlit ? 1.0f : 0.0f);
  if (see) {
    // see-through (drawn after everything solid): blended, and not hiding what's behind it
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    glDepthMask(GL_FALSE);
  }
  glBindVertexArray(m.vao);
  glDrawElementsInstanced(GL_TRIANGLES, m.shape.count, GL_UNSIGNED_INT, nullptr, m.count);
  draws++;
  triangles += long(m.shape.count / 3) * m.count;
  glBindVertexArray(0);
  if (see) {
    glDepthMask(GL_TRUE);
    glDisable(GL_BLEND);
  }
  if (see || unlit) glUniform2f(instanced_.mat, 1.0f, 0.0f);
  use(plain_);
}

bool Renderer::visible(const glm::vec3& lo, const glm::vec3& hi, float range) const {
  const glm::vec3 c = (lo + hi) * 0.5f;
  const float r = glm::length(hi - lo) * 0.5f;
  if (glm::length(glm::vec2(c.x - frame_.eye.x, c.z - frame_.eye.z)) - r > range) return false;
  // in front of the camera: test the box's corners against the clip-space frustum
  int outside[6] = {0, 0, 0, 0, 0, 0};
  for (int k = 0; k < 8; k++) {
    const glm::vec4 p = frame_.viewProj * glm::vec4(k & 1 ? hi.x : lo.x, k & 2 ? hi.y : lo.y, k & 4 ? hi.z : lo.z, 1);
    outside[0] += p.x < -p.w;
    outside[1] += p.x > p.w;
    outside[2] += p.y < -p.w;
    outside[3] += p.y > p.w;
    outside[4] += p.z < -p.w;
    outside[5] += p.z > p.w;
  }
  for (int o : outside)
    if (o == 8) return false;
  return true;
}
