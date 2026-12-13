#include "geometry.h"

#include <algorithm>
#include <cmath>
#include <unordered_map>

namespace {

Look LOOK;  // set once at start, from the logic bundle

bool drivable(const std::string& kind) {
  static const char* paths[] = {"footway", "path", "steps", "cycleway", "bridleway", "pedestrian", "track"};
  for (const char* p : paths)
    if (kind == p) return false;
  return true;
}

void push(Geometry& g, glm::vec3 p, glm::vec3 n, glm::vec3 c) { g.v.push_back({p.x, p.y, p.z, n.x, n.y, n.z, c.r, c.g, c.b}); }

}  // namespace

void setLook(const Look& l) { LOOK = l; }

Geometry terrainTile(World& w, int index, int stride) {
  Geometry g;
  const int n = w.coarseSamples;
  const float step = float(w.tileSize) / (n - 1);
  const float* h = &w.coarse[size_t(index) * n * n];
  const Tile& t = w.tiles[index];
  const auto& cover = w.cover(index);
  const glm::vec3 grass = rgb(LOOK.cover.at("grass"));
  auto heightAt = [&](int i, int j) { return h[std::clamp(j, 0, n - 1) * n + std::clamp(i, 0, n - 1)]; };
  const int m = (n - 1) / stride + 1;
  for (int j = 0; j < m; j++) {
    for (int i = 0; i < m; i++) {
      const int si = i * stride, sj = j * stride;
      const float x = t.tx * w.tileSize + si * step, z = t.tz * w.tileSize + sj * step;
      const float y = heightAt(si, sj);
      const float dx = heightAt(si + 1, sj) - heightAt(si - 1, sj), dz = heightAt(si, sj + 1) - heightAt(si, sj - 1);
      const glm::vec3 normal = glm::normalize(glm::vec3(-dx, 2 * step, -dz));
      glm::vec3 c = grass;
      if (!cover.empty()) {
        // the land cover is every 2 m; this sample is every 4 x stride m
        const int ci = std::min(w.coverSamples - 1, si * int(step) / w.coverStep);
        const int cj = std::min(w.coverSamples - 1, sj * int(step) / w.coverStep);
        const uint8_t k = cover[size_t(cj) * w.coverSamples + ci];
        if (k < w.coverClasses.size()) {
          auto it = LOOK.cover.find(w.coverClasses[k]);
          if (it != LOOK.cover.end()) c = rgb(it->second);
        }
      }
      if (y < w.seaLevel + 0.6f) c = glm::mix(c, rgb(LOOK.cover.at("sand")), 0.6f);  // the shore
      push(g, {x, y, z}, normal, c);
    }
  }
  for (int j = 0; j + 1 < m; j++)
    for (int i = 0; i + 1 < m; i++) {
      const uint32_t a = j * m + i, b = a + 1, c = a + m, d = c + 1;
      g.i.insert(g.i.end(), {a, c, b, b, c, d});
    }
  return g;
}

Geometry backdropMesh(const World& w, int stride) {
  Geometry g;
  const int n = w.backdropSamples;
  const float half = (n - 1) / 2.0f * w.backdropSpacing;
  const int m = (n - 1) / stride + 1;
  const glm::vec3 c = rgb(0x5f7a48);
  auto at = [&](int i, int j) { return w.backdrop[size_t(std::clamp(j, 0, n - 1)) * n + std::clamp(i, 0, n - 1)]; };
  for (int j = 0; j < m; j++)
    for (int i = 0; i < m; i++) {
      const int si = i * stride, sj = j * stride;
      const float y = at(si, sj) - 1.0f;  // under the tiles where both are
      const float dx = at(si + stride, sj) - at(si - stride, sj), dz = at(si, sj + stride) - at(si, sj - stride);
      const glm::vec3 normal = glm::normalize(glm::vec3(-dx, 4 * w.backdropSpacing * stride, -dz));
      push(g, {si * w.backdropSpacing - half, y, sj * w.backdropSpacing - half}, normal, y < w.seaLevel ? rgb(LOOK.sea) : c);
    }
  for (int j = 0; j + 1 < m; j++)
    for (int i = 0; i + 1 < m; i++) {
      const uint32_t a = j * m + i, b = a + 1, c2 = a + m, d = c2 + 1;
      g.i.insert(g.i.end(), {a, c2, b, b, c2, d});
    }
  return g;
}

Geometry roadsIn(const World& w, float x0, float z0, float x1, float z1) {
  Geometry g;
  const glm::vec3 up(0, 1, 0);
  for (const Road& r : w.roads) {
    const auto& p = r.points;
    if (p.size() < 4) continue;
    // the road belongs to the square its first point is in (the pipeline cuts roads at tile edges)
    if (p[0] < x0 || p[0] >= x1 || p[1] < z0 || p[1] >= z1) continue;
    const glm::vec3 colour = rgb(drivable(r.kind) ? LOOK.road : LOOK.path);
    const float half = r.width / 2;
    for (size_t k = 0; k + 3 < p.size(); k += 2) {
      const float ax = p[k], az = p[k + 1], bx = p[k + 2], bz = p[k + 3];
      const float len = std::hypot(bx - ax, bz - az);
      if (len < 0.01f) continue;
      const float rx = -(bz - az) / len * half, rz = (bx - ax) / len * half;
      // in pieces no longer than 4 m, so the road follows the ground
      const int pieces = std::max(1, int(std::ceil(len / 4)));
      for (int s = 0; s < pieces; s++) {
        const float t0 = float(s) / pieces, t1 = float(s + 1) / pieces;
        const float x0p = ax + (bx - ax) * t0, z0p = az + (bz - az) * t0, x1p = ax + (bx - ax) * t1, z1p = az + (bz - az) * t1;
        const uint32_t base = uint32_t(g.v.size());
        auto lift = [&](float x, float z) { return w.floorHeight(x, z) + 0.25f; };
        push(g, {x0p - rx, lift(x0p - rx, z0p - rz), z0p - rz}, up, colour);
        push(g, {x0p + rx, lift(x0p + rx, z0p + rz), z0p + rz}, up, colour);
        push(g, {x1p - rx, lift(x1p - rx, z1p - rz), z1p - rz}, up, colour);
        push(g, {x1p + rx, lift(x1p + rx, z1p + rz), z1p + rz}, up, colour);
        g.i.insert(g.i.end(), {base, base + 1, base + 2, base + 2, base + 1, base + 3});
      }
    }
  }
  return g;
}

std::vector<uint32_t> triangulate(const std::vector<float>& xz) {
  const int n = int(xz.size() / 2);
  std::vector<uint32_t> out;
  if (n < 3) return out;
  double area = 0;
  for (int a = 0, b = n - 1; a < n; b = a++) area += double(xz[b * 2]) * xz[a * 2 + 1] - double(xz[a * 2]) * xz[b * 2 + 1];
  std::vector<int> idx(n);
  for (int k = 0; k < n; k++) idx[k] = area > 0 ? k : n - 1 - k;  // counter-clockwise in (x, z)
  auto cross = [&](int a, int b, int c) {
    return (xz[b * 2] - xz[a * 2]) * (xz[c * 2 + 1] - xz[a * 2 + 1]) - (xz[b * 2 + 1] - xz[a * 2 + 1]) * (xz[c * 2] - xz[a * 2]);
  };
  auto inside = [&](int p, int a, int b, int c) { return cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0; };
  int guard = 0;
  while (idx.size() > 3 && guard++ < 10000) {
    bool clipped = false;
    for (size_t k = 0; k < idx.size(); k++) {
      const int a = idx[(k + idx.size() - 1) % idx.size()], b = idx[k], c = idx[(k + 1) % idx.size()];
      if (cross(a, b, c) <= 0) continue;  // a reflex corner
      bool ear = true;
      for (int p : idx)
        if (p != a && p != b && p != c && inside(p, a, b, c)) {
          ear = false;
          break;
        }
      if (!ear) continue;
      out.insert(out.end(), {uint32_t(a), uint32_t(b), uint32_t(c)});
      idx.erase(idx.begin() + long(k));
      clipped = true;
      break;
    }
    if (!clipped) break;  // not simple: give up on the rest
  }
  if (idx.size() == 3) out.insert(out.end(), {uint32_t(idx[0]), uint32_t(idx[1]), uint32_t(idx[2])});
  return out;
}

Geometry buildingsIn(const World& w, float x0, float z0, float x1, float z1) {
  Geometry g;
  for (size_t bi = 0; bi < w.buildings.size(); bi++) {
    const Building& b = w.buildings[bi];
    const auto& p = b.points;
    const int n = int(p.size() / 2);
    if (n < 3 || p[0] < x0 || p[0] >= x1 || p[1] < z0 || p[1] >= z1) continue;
    // each its own shade of stone
    const float shade = 0.85f + 0.3f * float((bi * 2654435761u) % 1000) / 1000.0f;
    const glm::vec3 wall = rgb(LOOK.wall) * shade, roof = rgb(LOOK.roof);
    const float bottom = b.base - 2.5f;  // into the ground on a slope
    // which way round the outline goes, so the walls face out
    double area = 0;
    for (int a = 0, c = n - 1; a < n; c = a++) area += double(p[c * 2]) * p[a * 2 + 1] - double(p[a * 2]) * p[c * 2 + 1];
    const float dir = area > 0 ? 1.0f : -1.0f;
    for (int a = 0; a < n; a++) {
      const int c = (a + 1) % n;
      const float ax = p[a * 2], az = p[a * 2 + 1], cx = p[c * 2], cz = p[c * 2 + 1];
      const float len = std::hypot(cx - ax, cz - az);
      if (len < 0.01f) continue;
      const glm::vec3 normal(-(cz - az) / len * dir, 0, (cx - ax) / len * dir);
      const uint32_t base = uint32_t(g.v.size());
      push(g, {ax, bottom, az}, normal, wall);
      push(g, {cx, bottom, cz}, normal, wall);
      push(g, {ax, b.top, az}, normal, wall);
      push(g, {cx, b.top, cz}, normal, wall);
      if (dir > 0) g.i.insert(g.i.end(), {base, base + 2, base + 1, base + 1, base + 2, base + 3});
      else g.i.insert(g.i.end(), {base, base + 1, base + 2, base + 1, base + 3, base + 2});
    }
    // a flat roof (the web game pitches them; that comes later here)
    const uint32_t top = uint32_t(g.v.size());
    for (int a = 0; a < n; a++) push(g, {p[a * 2], b.top, p[a * 2 + 1]}, {0, 1, 0}, roof);
    const auto tri = triangulate(p);
    for (size_t k = 0; k + 2 < tri.size(); k += 3) g.i.insert(g.i.end(), {top + tri[k], top + tri[k + 2], top + tri[k + 1]});
  }
  return g;
}

Geometry waterMesh(const World& w) {
  Geometry g;
  const glm::vec3 c = rgb(LOOK.water);
  for (const Water& wt : w.water) {
    const uint32_t base = uint32_t(g.v.size());
    for (size_t k = 0; k + 1 < wt.points.size(); k += 2) push(g, {wt.points[k], wt.level + 0.05f, wt.points[k + 1]}, {0, 1, 0}, c);
    const auto tri = triangulate(wt.points);
    for (size_t k = 0; k + 2 < tri.size(); k += 3) g.i.insert(g.i.end(), {base + tri[k], base + tri[k + 2], base + tri[k + 1]});
  }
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
