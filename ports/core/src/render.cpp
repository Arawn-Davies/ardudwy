#include "render.h"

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
  for (int a = 0; a < 3; a++) {
    glEnableVertexAttribArray(a);
    glVertexAttribPointer(a, 3, GL_FLOAT, GL_FALSE, sizeof(Vertex), reinterpret_cast<void*>(uintptr_t(a * 12)));
  }
  glBindVertexArray(0);
  count = int(g.i.size());
}

void Mesh::free() {
  if (vao) glDeleteVertexArrays(1, &vao);
  if (vbo) glDeleteBuffers(1, &vbo);
  if (ibo) glDeleteBuffers(1, &ibo);
  vao = vbo = ibo = 0;
  count = 0;
}

namespace {

const char* VS = R"(#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColour;
uniform mat4 uViewProj;
uniform mat4 uModel;
out vec3 vNormal;
out vec3 vColour;
out vec3 vWorld;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vNormal = mat3(uModel) * aNormal;
  vColour = aColour;
  gl_Position = uViewProj * w;
}
)";

const char* FS = R"(#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vColour;
in vec3 vWorld;
uniform vec3 uSun;
uniform vec3 uSky;
uniform vec3 uEye;
uniform vec2 uFog;
out vec4 outColour;
void main() {
  vec3 n = normalize(vNormal);
  float sun = max(dot(n, uSun), 0.0);
  float skyLight = 0.5 + 0.5 * n.y;
  vec3 lit = vColour * (vec3(1.0, 0.96, 0.88) * sun * 1.1 + uSky * skyLight * 0.55 + vec3(0.06));
  float d = length(vWorld - uEye);
  float fog = clamp((d - uFog.x) / (uFog.y - uFog.x), 0.0, 1.0);
  vec3 c = mix(lit, uSky, fog * fog);
  outColour = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}
)";

unsigned compile(unsigned kind, const char* src) {
  unsigned s = glCreateShader(kind);
  glShaderSource(s, 1, &src, nullptr);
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

Renderer::Renderer() {
  program_ = glCreateProgram();
  glAttachShader(program_, compile(GL_VERTEX_SHADER, VS));
  glAttachShader(program_, compile(GL_FRAGMENT_SHADER, FS));
  glLinkProgram(program_);
  int ok = 0;
  glGetProgramiv(program_, GL_LINK_STATUS, &ok);
  if (!ok) throw std::runtime_error("shader program didn't link");
  uViewProj_ = glGetUniformLocation(program_, "uViewProj");
  uModel_ = glGetUniformLocation(program_, "uModel");
  uSun_ = glGetUniformLocation(program_, "uSun");
  uSky_ = glGetUniformLocation(program_, "uSky");
  uEye_ = glGetUniformLocation(program_, "uEye");
  uFog_ = glGetUniformLocation(program_, "uFog");
}

void Renderer::begin(const Frame& f, int width, int height) {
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
  glUseProgram(program_);
  glUniformMatrix4fv(uViewProj_, 1, GL_FALSE, glm::value_ptr(f.viewProj));
  glUniform3fv(uSun_, 1, glm::value_ptr(f.sunDir));
  glUniform3fv(uSky_, 1, glm::value_ptr(f.sky));
  glUniform3fv(uEye_, 1, glm::value_ptr(f.eye));
  glUniform2f(uFog_, f.fogNear, f.fogFar);
}

void Renderer::draw(const Mesh& m, const glm::mat4& model, bool offset) {
  if (!m.ready()) return;
  if (offset) {
    glEnable(GL_POLYGON_OFFSET_FILL);
    glPolygonOffset(4, 4);
  }
  glUniformMatrix4fv(uModel_, 1, GL_FALSE, glm::value_ptr(model));
  glBindVertexArray(m.vao);
  glDrawElements(GL_TRIANGLES, m.count, GL_UNSIGNED_INT, nullptr);
  if (offset) glDisable(GL_POLYGON_OFFSET_FILL);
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
