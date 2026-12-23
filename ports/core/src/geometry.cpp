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
  const bool codes = a.code.size() == n;  // (its scan, or its window: src/world/skins.ts skinCode)
  g.v.reserve(n);
  for (size_t k = 0; k < n; k++) {
    // vertex colours are multiplied by the material's colour, as three.js does
    const glm::vec3 c = own ? glm::vec3(a.colour[k * 3], a.colour[k * 3 + 1], a.colour[k * 3 + 2]) * base : base;
    g.v.push_back({a.position[k * 3], a.position[k * 3 + 1], a.position[k * 3 + 2], a.normal[k * 3], a.normal[k * 3 + 1], a.normal[k * 3 + 2], c.r, c.g, c.b, codes && a.code[k] > 0 ? a.code[k] : glow});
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
    for (int i = 0; i <= n; i++) push(g, {-half + 2 * half * i / n, level, -half + 2 * half * j / n}, up, c);  // (at the level the game uses, as the web game's)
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

int addGridLods(Geometry& g) {
  // the grid's points: the distinct x and z (the top of each column; a skirt point sits under one)
  if (g.v.size() < 9 || g.i.empty()) return 0;
  std::vector<float> xs, zs;
  for (const auto& p : g.v) {
    xs.push_back(p.x);
    zs.push_back(p.z);
  }
  auto distinct = [](std::vector<float>& a) {
    std::sort(a.begin(), a.end());
    std::vector<float> out;
    for (float v : a)
      if (out.empty() || v - out.back() > 0.5f) out.push_back(v);  // (half a metre: float rounding far from the origin; grids are 2 m or more)
    return out;
  };
  const std::vector<float> ux = distinct(xs), uz = distinct(zs);
  size_t n = ux.size();
  std::vector<int> top, low;
  bool skirted = false;
  const size_t side = size_t(std::lround(std::sqrt(double(g.v.size()))));
  if (n == uz.size() && n >= 5 && (g.v.size() == n * n || g.v.size() == n * n + 4 * n)) {
    // a true grid (its points on shared rows and columns), perhaps with a skirt: placed by position
    const size_t grid = n * n;
    skirted = g.v.size() != grid;
    auto at = [&](const std::vector<float>& u, float v) { return size_t(std::lower_bound(u.begin(), u.end(), v - 0.5f) - u.begin()); };
    top.assign(grid, -1);
    low.assign(grid, -1);
    for (size_t k = 0; k < g.v.size(); k++) {
      const size_t c = at(uz, g.v[k].z) * n + at(ux, g.v[k].x);
      if (c >= grid) return 0;
      if (top[c] < 0) top[c] = int(k);
      else if (g.v[k].y > g.v[size_t(top[c])].y) {
        low[c] = top[c];
        top[c] = int(k);
      } else
        low[c] = int(k);
    }
  } else if (side >= 5 && side * side == g.v.size()) {
    // n by n points, some nudged off their rows (the backdrop, meeting the tiles' edges): placed by their
    // order, row by row, if every row runs the same way
    n = side;
    const float dir = g.v[1].x - g.v[0].x;
    for (size_t z = 0; z < n; z++)
      for (size_t x = 0; x + 1 < n; x++)
        if ((g.v[z * n + x + 1].x - g.v[z * n + x].x) * dir <= 0) return 0;
    top.resize(n * n);
    for (size_t k = 0; k < n * n; k++) top[k] = int(k);
    low.assign(n * n, -1);
  } else
    return 0;
  for (int t : top)
    if (t < 0) return 0;
  // which way the original faces: its first triangle's turn, seen from above
  auto turn = [&](uint32_t a, uint32_t b, uint32_t c) {
    const Vertex &p = g.v[a], &q = g.v[b], &r = g.v[c];
    return (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  };
  float sense = 0;
  for (size_t k = 0; k + 2 < g.i.size() && sense == 0; k += 3) sense = turn(g.i[k], g.i[k + 1], g.i[k + 2]);
  if (sense == 0) return 0;
  const size_t cells = n - 1;
  g.gridStep = (ux.back() - ux.front()) / float(cells);
  int added = 0;
  for (size_t step : {2, 4, 8}) {
    if (cells % step || cells / step < 1) break;
    const int offset = int(g.i.size());
    auto tri = [&](uint32_t a, uint32_t b, uint32_t c) {
      if ((turn(a, b, c) > 0) != (sense > 0)) std::swap(b, c);
      g.i.insert(g.i.end(), {a, b, c});
    };
    auto pt = [&](size_t x, size_t z) { return uint32_t(top[z * n + x]); };
    for (size_t z = 0; z < cells; z += step)
      for (size_t x = 0; x < cells; x += step) {
        tri(pt(x, z), pt(x + step, z), pt(x + step, z + step));
        tri(pt(x, z), pt(x + step, z + step), pt(x, z + step));
      }
    if (skirted) {
      // the skirt along each edge, between the kept points (both faces: it's seen from either side)
      auto curtain = [&](size_t x0, size_t z0, size_t x1, size_t z1) {
        const int a = top[z0 * n + x0], b = top[z1 * n + x1], la = low[z0 * n + x0], lb = low[z1 * n + x1];
        if (la < 0 || lb < 0) return;
        g.i.insert(g.i.end(), {uint32_t(a), uint32_t(b), uint32_t(lb), uint32_t(a), uint32_t(lb), uint32_t(la)});
        g.i.insert(g.i.end(), {uint32_t(a), uint32_t(lb), uint32_t(b), uint32_t(a), uint32_t(la), uint32_t(lb)});
      };
      for (size_t k = 0; k < cells; k += step) {
        curtain(k, 0, k + step, 0);
        curtain(k, cells, k + step, cells);
        curtain(0, k, 0, k + step);
        curtain(cells, k, cells, k + step);
      }
    }
    g.lods.emplace_back(offset, int(g.i.size()) - offset);
    added++;
  }
  return added;
}

Geometry farShape(const Geometry& g) {
  Geometry out;
  if (g.v.empty()) return out;
  float y0 = g.v[0].y, y1 = y0;
  for (const auto& p : g.v) {
    y0 = std::min(y0, p.y);
    y1 = std::max(y1, p.y);
  }
  // the canopy: what's above the lower third
  const float cut = y0 + (y1 - y0) * 0.33f;
  glm::vec3 lo(1e9f), hi(-1e9f), colour(0), trunk(0);
  int n = 0, t = 0;
  for (const auto& p : g.v) {
    if (p.y >= cut) {
      lo = glm::min(lo, glm::vec3(p.x, p.y, p.z));
      hi = glm::max(hi, glm::vec3(p.x, p.y, p.z));
      colour += glm::vec3(p.r, p.g, p.b);
      n++;
    } else {
      trunk += glm::vec3(p.r, p.g, p.b);
      t++;
    }
  }
  if (!n) return out;
  colour /= float(n);
  trunk = t ? trunk / float(t) : colour;
  const glm::vec3 c = (lo + hi) * 0.5f;
  const float mid = lo.y + (hi.y - lo.y) * 0.4f;
  const glm::vec3 top(c.x, hi.y, c.z), bottom(c.x, lo.y, c.z);
  const glm::vec3 ring[4] = {{lo.x, mid, c.z}, {c.x, mid, hi.z}, {hi.x, mid, c.z}, {c.x, mid, lo.z}};
  auto face = [&](glm::vec3 a, glm::vec3 b, glm::vec3 d, glm::vec3 col) {
    glm::vec3 nrm = glm::normalize(glm::cross(b - a, d - a));
    if (glm::dot(nrm, (a + b + d) / 3.0f - c) < 0) {
      std::swap(b, d);
      nrm = -nrm;
    }
    const uint32_t base = uint32_t(out.v.size());
    for (const glm::vec3& p : {a, b, d}) out.v.push_back({p.x, p.y, p.z, nrm.x, nrm.y, nrm.z, col.r, col.g, col.b});
    out.i.insert(out.i.end(), {base, base + 1, base + 2});
  };
  for (int k = 0; k < 4; k++) {
    face(top, ring[k], ring[(k + 1) % 4], colour);
    face(bottom, ring[(k + 1) % 4], ring[k], colour);
  }
  // a stub of trunk under it: one thin upright pair of faces, crossed
  const float w = std::max(0.15f, (hi.x - lo.x) * 0.06f);
  for (int k = 0; k < 2; k++) {
    const glm::vec3 a(c.x - (k ? 0 : w), y0, c.z - (k ? w : 0)), b(c.x + (k ? 0 : w), y0, c.z + (k ? w : 0));
    const glm::vec3 a2(a.x, lo.y + 0.01f, a.z), b2(b.x, lo.y + 0.01f, b.z);
    for (int side = 0; side < 2; side++) {
      const uint32_t base = uint32_t(out.v.size());
      const glm::vec3 nrm = k ? glm::vec3(side ? 1 : -1, 0, 0) : glm::vec3(0, 0, side ? 1 : -1);
      for (const glm::vec3& p : {a, b, b2, a2}) out.v.push_back({p.x, p.y, p.z, nrm.x, nrm.y, nrm.z, trunk.r, trunk.g, trunk.b});
      if (side) out.i.insert(out.i.end(), {base, base + 1, base + 2, base, base + 2, base + 3});
      else out.i.insert(out.i.end(), {base, base + 2, base + 1, base, base + 3, base + 2});
    }
  }
  return out;
}
