// Drawing: one shader (sun, sky light, fog, vertex colours) and meshes built on the CPU, uploaded once.
#pragma once

#include <cstdint>
#include <vector>

#include <glm/glm.hpp>

struct Vertex {
  float x, y, z;
  float nx, ny, nz;
  float r, g, b;
};

/** Triangles on the CPU, before upload. */
struct Geometry {
  std::vector<Vertex> v;
  std::vector<uint32_t> i;
  void add(const Geometry& o);
  bool empty() const { return i.empty(); }
};

/** A mesh on the GPU, with the box round it for culling. */
struct Mesh {
  unsigned vao = 0, vbo = 0, ibo = 0;
  int count = 0;
  glm::vec3 lo{0}, hi{0};
  void upload(const Geometry& g);
  void free();
  bool ready() const { return count > 0; }
};

struct Frame {
  glm::mat4 viewProj;
  glm::vec3 eye;
  glm::vec3 sunDir;  // towards the sun
  glm::vec3 sky;     // fog and sky colour
  float fogNear, fogFar;
};

class Renderer {
 public:
  Renderer();
  void begin(const Frame& f, int width, int height);
  /** Draw `m` moved by `model`. `offset` pushes it back in depth (for the backdrop under the tiles). */
  void draw(const Mesh& m, const glm::mat4& model = glm::mat4(1), bool offset = false);
  /** Whether a box is in front of the camera and within `range` of it (a cheap cull). */
  bool visible(const glm::vec3& lo, const glm::vec3& hi, float range) const;

 private:
  unsigned program_ = 0;
  int uViewProj_ = -1, uModel_ = -1, uSun_ = -1, uSky_ = -1, uEye_ = -1, uFog_ = -1;
  Frame frame_{};
};

glm::vec3 rgb(uint32_t hex);
