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

long long gpuBytes = 0;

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
  bytes = g.v.size() * sizeof(Vertex) + g.i.size() * sizeof(uint32_t);
  gpuBytes += (long long)bytes;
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
  gpuBytes -= (long long)bytes;
  bytes = 0;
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
uniform vec3 uEye;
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
  vec4 w = m * vec4(aPos, 1.0);  // (relative to the camera: uModel has the camera taken out, Renderer::relative)
  vWorld = w.xyz + uEye;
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
// what the surface is made of (src/world/materials.ts), laid on by world position as the web game's photo.ts
// and surfaces.ts do: a photograph (0 none, 1 from above, 2 from all sides), or else a surface detail
uniform int uPhoto;
uniform int uPhotoTone;   // 1: its brightness only (the grass), keeping the surface's own colour
uniform vec4 uPhotoK;     // 1/metres, wash, relief, gain
uniform sampler2D uPhotoColour;
uniform sampler2D uPhotoNormal;
uniform int uDetail;
uniform vec2 uDetailK;    // 1/metres, strength
uniform sampler2D uDetailMap;
// the water (world/waterLook.ts): 1 for the sea and the lakes; the time; the ground under it round the camera
uniform int uWater;
uniform float uTime;
uniform highp sampler2D uGround;
uniform vec4 uGroundK;
uniform vec4 uCutA;  // indoors, the room the ground isn't drawn in: its middle (x, z) and its long wall's way (x, z)
uniform vec4 uCutB;  // its half length and width, its floor, and 1 while it's cut (the ground's meshes only)
out vec4 outColour;
// a map sampled from above, or blended across the three axes by which way the surface faces
vec4 laid(sampler2D m, vec3 p, vec3 w, int from) {
  if (from == 1) return texture(m, p.xz);
  return texture(m, p.zy) * w.x + texture(m, p.xz) * w.y + texture(m, p.xy) * w.z;
}
void main() {
  if (uCutB.w > 0.5) {
    vec2 d = vWorld.xz - uCutA.xy;
    if (abs(dot(d, uCutA.zw)) < uCutB.x && abs(dot(d, vec2(-uCutA.w, uCutA.z))) < uCutB.y && vWorld.y > uCutB.z) discard;
  }
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;  // (a two-sided surface seen from behind, lit as three.js lights it)
  vec3 base = vColour;
  float dist = length(vWorld - uEye);
#ifdef LOOKS
  if (uPhoto > 0) {
    vec3 p = vWorld * uPhotoK.x;
    vec3 w = pow(abs(n), vec3(4.0));
    w /= (w.x + w.y + w.z + 1e-5);
    float near = 1.0 - smoothstep(60.0, 260.0, dist);
    vec3 photo = laid(uPhotoColour, p, w, uPhoto).rgb;
    float b = dot(photo, vec3(0.299, 0.587, 0.114));
    vec3 tone = uPhotoTone == 1 ? vec3(b * uPhotoK.w * 1.1) : mix(photo, vec3(b), uPhotoK.y) * uPhotoK.w;
    base *= mix(vec3(1.0), tone, near);
    // the photo's relief, bending the light as the web game's normal map does
    float k = uPhotoK.z * near;
    if (uPhoto == 1) {
      vec3 t = texture(uPhotoNormal, p.xz).xyz * 2.0 - 1.0;
      n = normalize(vec3(n.x + t.x * k, n.y, n.z + t.y * k));
    } else {
      vec3 tx = texture(uPhotoNormal, p.zy).xyz * 2.0 - 1.0;
      vec3 ty = texture(uPhotoNormal, p.xz).xyz * 2.0 - 1.0;
      vec3 tz = texture(uPhotoNormal, p.xy).xyz * 2.0 - 1.0;
      vec3 nx = vec3(n.x, n.y + tx.y * k, n.z + tx.x * k);
      vec3 ny = vec3(n.x + ty.x * k, n.y, n.z + ty.y * k);
      vec3 nz = vec3(n.x + tz.x * k, n.y + tz.y * k, n.z);
      n = normalize(nx * w.x + ny * w.y + nz * w.z);
    }
  } else if (uDetail > 0) {
    vec3 p = vWorld * uDetailK.x;
    vec3 w = pow(abs(n), vec3(4.0));
    w /= (w.x + w.y + w.z + 1e-5);
    float d = laid(uDetailMap, p, w, uDetail).r;
    float far = 1.0 - smoothstep(40.0, 220.0, dist);  // (fades with distance, where it'd only show as a repeat)
    base *= mix(1.0, d * 2.0, uDetailK.y * far);
  }
#endif
  float sun = max(dot(n, uSun), 0.0) * uLight.x * 0.45;
  float skyLight = (0.5 + 0.5 * n.y) * uLight.y;
  vec3 lit = base * (vec3(1.0, 0.96, 0.88) * sun + uSky * skyLight * 0.9 + vec3(0.03));
  // lit windows after dark
  lit += vGlow * uLight.z * vec3(1.0, 0.72, 0.38) * 0.9;
  if (uWater == 1) lit = waterShade(vColour, vWorld, uEye, uSun, uSky, uLight.x, uLight.y, uTime, vWorld.y - groundUnder(uGround, uGroundK, vWorld.xz));
  if (uMat.y > 0.5) lit = vColour;
  // haze and fog as the air makes them (world/fog.ts): thicker low down, exponential with distance
  float fog = fogAmount(uFog.x, uFog.y, length(vWorld - uEye), uEye.y - uFog.z, vWorld.y - uFog.z);
  vec3 c = mix(lit, uSky, fog);
  outColour = vec4(pow(c, vec3(1.0 / 2.2)), uMat.x);
}
)";

unsigned compile(unsigned kind, const char* src, bool instanced = false) {
  unsigned s = glCreateShader(kind);
  const char* parts[2] = {shaderHeader(instanced), src};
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

Renderer::Renderer(const std::string& fogGlsl, const std::string& waterGlsl) {
  const std::string fs = fogGlsl + waterGlsl + FS;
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
    p.photo = glGetUniformLocation(p.id, "uPhoto");
    p.photoTone = glGetUniformLocation(p.id, "uPhotoTone");
    p.photoK = glGetUniformLocation(p.id, "uPhotoK");
    p.detail = glGetUniformLocation(p.id, "uDetail");
    p.detailK = glGetUniformLocation(p.id, "uDetailK");
    p.water = glGetUniformLocation(p.id, "uWater");
    p.time = glGetUniformLocation(p.id, "uTime");
    p.groundK = glGetUniformLocation(p.id, "uGroundK");
    p.cutA = glGetUniformLocation(p.id, "uCutA");
    p.cutB = glGetUniformLocation(p.id, "uCutB");
    glUseProgram(p.id);
    glUniform2f(p.mat, 1.0f, 0.0f);  // opaque and lit, unless a draw says otherwise
    // the look's textures on their own units (the colour 1, the relief 2, the detail 3); plain to begin with
    glUniform1i(glGetUniformLocation(p.id, "uPhotoColour"), 1);
    glUniform1i(glGetUniformLocation(p.id, "uPhotoNormal"), 2);
    glUniform1i(glGetUniformLocation(p.id, "uDetailMap"), 3);
    glUniform1i(glGetUniformLocation(p.id, "uGround"), 4);
    glUniform1i(p.water, 0);
    glUniform1i(p.photo, 0);
    glUniform1i(p.detail, 0);
    return p;
  };
  plain_ = make(false);
  instanced_ = make(true);
}

void Renderer::setLooks(const Looks* looks) { looks_ = looks; }

void Renderer::look(const Program& p, int k) {
  // what a draw's surface is made of: its photo or detail and their textures (plain: neither)
  const SurfaceLook* l = looks_ && k >= 0 ? &looks_->at(k) : nullptr;
  glUniform1i(p.photo, l ? l->photo : 0);
  glUniform1i(p.detail, l ? l->detail : 0);
  glUniform1i(p.water, l && l->water ? 1 : 0);
  if (!l) return;
  if (l->photo) {
    glUniform1i(p.photoTone, l->brightness ? 1 : 0);
    glUniform4f(p.photoK, l->photoScale, l->wash, l->relief, l->gain);
    glActiveTexture(GL_TEXTURE1);
    glBindTexture(GL_TEXTURE_2D, l->colour);
    glActiveTexture(GL_TEXTURE2);
    glBindTexture(GL_TEXTURE_2D, l->normal);
  } else if (l->detail) {
    glUniform2f(p.detailK, l->detailScale, l->strength);
    glActiveTexture(GL_TEXTURE3);
    glBindTexture(GL_TEXTURE_2D, l->detailMap);
  }
  glActiveTexture(GL_TEXTURE0);
}

glm::mat4 Renderer::relative(const glm::mat4& model) const {
  glm::dmat4 d(model);
  d[3][0] -= double(frame_.eye.x);
  d[3][1] -= double(frame_.eye.y);
  d[3][2] -= double(frame_.eye.z);
  return glm::mat4(d);
}

void Renderer::use(const Program& p) {
  glUseProgram(p.id);
  glUniformMatrix4fv(p.viewProj, 1, GL_FALSE, glm::value_ptr(frame_.viewProjRel));
  glUniform3fv(p.sun, 1, glm::value_ptr(frame_.sunDir));
  glUniform3fv(p.sky, 1, glm::value_ptr(frame_.sky));
  glUniform3fv(p.eye, 1, glm::value_ptr(frame_.eye));
  glUniform3f(p.fog, frame_.fogBeta, frame_.fogHeight, frame_.seaLevel);
  glUniform3f(p.light, frame_.sun, frame_.ambient, frame_.night);
  glUniform1f(p.time, frame_.time);
  glUniform4fv(p.groundK, 1, groundK_);
  glActiveTexture(GL_TEXTURE4);
  glBindTexture(GL_TEXTURE_2D, ground_);
  glActiveTexture(GL_TEXTURE0);
}

void Renderer::setGround(const std::vector<float>& heights, int size, float x0, float z0, float step) {
  if (!ground_) glGenTextures(1, &ground_);
  glActiveTexture(GL_TEXTURE4);
  glBindTexture(GL_TEXTURE_2D, ground_);
  // (one float a texel, read with texelFetch and blended in the shader: no float filtering needed)
  glTexImage2D(GL_TEXTURE_2D, 0, GL_R32F, size, size, 0, GL_RED, GL_FLOAT, heights.data());
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  glActiveTexture(GL_TEXTURE0);
  groundK_[0] = x0;
  groundK_[1] = z0;
  groundK_[2] = 1.0f / step;
  groundK_[3] = float(size);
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
  look(plain_, -1);
  plainLook_ = -1;
}

void Renderer::setCut(bool indoors, const float box[7]) {
  cutOn_ = indoors;
  if (indoors) std::copy(box, box + 7, cut_);
  cutting_ = -1;  // (set again on the next ground drawn)
}

void Renderer::cutGround(bool ground) {
  const int want = cutOn_ && ground ? 1 : 0;
  if (want == cutting_) return;
  cutting_ = want;
  GLint was = 0;
  glGetIntegerv(GL_CURRENT_PROGRAM, &was);  // (put back as it was: whoever's drawing goes on with their own)
  for (const Program* p : {&plain_, &instanced_}) {
    if (p->cutB < 0) continue;
    glUseProgram(p->id);
    glUniform4f(p->cutA, cut_[0], cut_[1], cut_[2], cut_[3]);
    glUniform4f(p->cutB, cut_[4], cut_[5], cut_[6], float(want));
  }
  glUseProgram(GLuint(was));
}

void Renderer::draw(const Mesh& m, const glm::mat4& model, bool offset, int lod, int lk) {
  if (!m.ready()) return;
  if (lk != plainLook_) {
    look(plain_, lk);
    plainLook_ = lk;
  }
  if (offset) {
    glEnable(GL_POLYGON_OFFSET_FILL);
    glPolygonOffset(4, 4);
  }
  if (m.twoSided) glDisable(GL_CULL_FACE);
  const glm::mat4 rel = relative(model);
  glUniformMatrix4fv(plain_.model, 1, GL_FALSE, glm::value_ptr(rel));
  glBindVertexArray(m.vao);
  const bool coarse = lod > 0 && lod <= int(m.lods.size());
  const int n = coarse ? m.lods[size_t(lod - 1)].second : m.count;
  glDrawElements(GL_TRIANGLES, n, GL_UNSIGNED_INT, reinterpret_cast<void*>(uintptr_t(coarse ? m.lods[size_t(lod - 1)].first : 0) * 4));
  draws++;
  triangles += n / 3;
  if (offset) glDisable(GL_POLYGON_OFFSET_FILL);
  if (m.twoSided) glEnable(GL_CULL_FACE);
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
  bytes = data.size() * sizeof(float);
  gpuBytes += (long long)bytes;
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
  gpuBytes += (long long)(data.size() * sizeof(float)) - (long long)bytes;
  bytes = data.size() * sizeof(float);
}

void Instanced::free() {
  if (instances) glDeleteBuffers(1, &instances);
  if (vao) glDeleteVertexArrays(1, &vao);
  instances = vao = 0;
  count = 0;
  gpuBytes -= (long long)bytes;
  bytes = 0;
}

void Renderer::draw(const Instanced& m, const glm::mat4& model, float alpha, bool unlit, int lk) {
  if (!m.count || alpha <= 0) return;
  use(instanced_);
  look(instanced_, lk);
  plainLook_ = -2;  // (its textures are bound now: the plain program's look, cached, binds its own again)
  const glm::mat4 rel = relative(model);
  glUniformMatrix4fv(instanced_.model, 1, GL_FALSE, glm::value_ptr(rel));
  const bool see = alpha < 1;
  if (see || unlit) glUniform2f(instanced_.mat, alpha, unlit ? 1.0f : 0.0f);
  if (see) {
    // see-through (drawn after everything solid): blended, and not hiding what's behind it
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    glDepthMask(GL_FALSE);
  }
  glBindVertexArray(m.vao);
  if (m.shape.twoSided) glDisable(GL_CULL_FACE);  // (seen from either face, as three.js's DoubleSide)
  glDrawElementsInstanced(GL_TRIANGLES, m.shape.count, GL_UNSIGNED_INT, nullptr, m.count);
  if (m.shape.twoSided) glEnable(GL_CULL_FACE);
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
