#include "geometry.h"

#include <algorithm>
#include <cmath>
#include <unordered_map>

namespace {

Look LOOK;  // set once at start, from the logic bundle

void push(Geometry& g, glm::vec3 p, glm::vec3 n, glm::vec3 c) { g.v.push_back({p.x, p.y, p.z, n.x, n.y, n.z, c.r, c.g, c.b}); }

}  // namespace

void setLook(const Look& l) { LOOK = l; }
const Look& look() { return LOOK; }





Geometry fromArrays(const Arrays& a, uint32_t hex, float glow) {
  Geometry g;
  const size_t n = a.position.size() / 3;
  if (!n || a.normal.size() != a.position.size()) return g;
  const glm::vec3 base = rgb(hex);
  const bool own = a.colour.size() == a.position.size();
  g.v.reserve(n);
  for (size_t k = 0; k < n; k++) {
    // vertex colours are multiplied by the material's colour, as three.js does
    const glm::vec3 c = own ? glm::vec3(a.colour[k * 3], a.colour[k * 3 + 1], a.colour[k * 3 + 2]) * base : base;
    g.v.push_back({a.position[k * 3], a.position[k * 3 + 1], a.position[k * 3 + 2], a.normal[k * 3], a.normal[k * 3 + 1], a.normal[k * 3 + 2], c.r, c.g, c.b, glow});
  }
  if (!a.index.empty()) g.i = a.index;
  else
    for (uint32_t k = 0; k < n; k++) g.i.push_back(k);
  return g;
}


Geometry seaMesh(float half, float level) {
  Geometry g;
  const glm::vec3 c = rgb(LOOK.sea), up(0, 1, 0);
  const int n = 16;  // a grid, so no triangle is enormous
  for (int j = 0; j <= n; j++)
    for (int i = 0; i <= n; i++) push(g, {-half + 2 * half * i / n, level - 0.2f, -half + 2 * half * j / n}, up, c);
  for (int j = 0; j < n; j++)
    for (int i = 0; i < n; i++) {
      const uint32_t a = j * (n + 1) + i, b = a + 1, c2 = a + n + 1, d = c2 + 1;
      g.i.insert(g.i.end(), {a, c2, b, b, c2, d});
    }
  return g;
}

Geometry figureMesh(uint32_t top, uint32_t legs) {
  Geometry g;
  auto box = [&](glm::vec3 lo, glm::vec3 hi, glm::vec3 c) {
    const glm::vec3 faces[6][4] = {
        {{lo.x, lo.y, hi.z}, {hi.x, lo.y, hi.z}, {lo.x, hi.y, hi.z}, {hi.x, hi.y, hi.z}},  // +z
        {{hi.x, lo.y, lo.z}, {lo.x, lo.y, lo.z}, {hi.x, hi.y, lo.z}, {lo.x, hi.y, lo.z}},  // -z
        {{hi.x, lo.y, hi.z}, {hi.x, lo.y, lo.z}, {hi.x, hi.y, hi.z}, {hi.x, hi.y, lo.z}},  // +x
        {{lo.x, lo.y, lo.z}, {lo.x, lo.y, hi.z}, {lo.x, hi.y, lo.z}, {lo.x, hi.y, hi.z}},  // -x
        {{lo.x, hi.y, hi.z}, {hi.x, hi.y, hi.z}, {lo.x, hi.y, lo.z}, {hi.x, hi.y, lo.z}},  // +y
        {{lo.x, lo.y, lo.z}, {hi.x, lo.y, lo.z}, {lo.x, lo.y, hi.z}, {hi.x, lo.y, hi.z}},  // -y
    };
    const glm::vec3 normals[6] = {{0, 0, 1}, {0, 0, -1}, {1, 0, 0}, {-1, 0, 0}, {0, 1, 0}, {0, -1, 0}};
    for (int f = 0; f < 6; f++) {
      const uint32_t base = uint32_t(g.v.size());
      for (const auto& p : faces[f]) push(g, p, normals[f], c);
      g.i.insert(g.i.end(), {base, base + 1, base + 2, base + 2, base + 1, base + 3});
    }
  };
  const glm::vec3 t = rgb(top), l = rgb(legs), skin = rgb(0xc89a7a);
  box({-0.17f, 0.0f, -0.1f}, {-0.02f, 0.85f, 0.1f}, l);
  box({0.02f, 0.0f, -0.1f}, {0.17f, 0.85f, 0.1f}, l);
  box({-0.24f, 0.85f, -0.13f}, {0.24f, 1.45f, 0.13f}, t);
  box({-0.34f, 0.9f, -0.08f}, {-0.24f, 1.42f, 0.08f}, t);
  box({0.24f, 0.9f, -0.08f}, {0.34f, 1.42f, 0.08f}, t);
  box({-0.12f, 1.47f, -0.12f}, {0.12f, 1.75f, 0.12f}, skin);
  return g;
}
