#include "world.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <stdexcept>

#include "json.hpp"

using nlohmann::json;

namespace {

std::vector<uint8_t> readFile(const std::string& path) {
  std::ifstream f(path, std::ios::binary);
  if (!f) throw std::runtime_error("can't open " + path);
  return std::vector<uint8_t>((std::istreambuf_iterator<char>(f)), std::istreambuf_iterator<char>());
}

json readJson(const std::string& path) {
  auto bytes = readFile(path);
  return json::parse(bytes.begin(), bytes.end());
}

/** uint16 little-endian heights to metres: value * scale + offset. */
std::vector<float> decodeHeights(const uint8_t* p, size_t count, float scale, float offset) {
  std::vector<float> out(count);
  for (size_t i = 0; i < count; i++) out[i] = float(p[i * 2] | (p[i * 2 + 1] << 8)) * scale + offset;
  return out;
}

int64_t key(int tx, int tz) { return (int64_t(tx) << 32) ^ uint32_t(tz); }

std::vector<float> flatPoints(const json& pts) {
  std::vector<float> out;
  out.reserve(pts.size());
  for (const auto& v : pts) out.push_back(v.get<float>());
  return out;
}

}  // namespace

World::World(const std::string& root) : root_(root) {
  const json m = readJson(root + "manifest.json");
  tileSize = m.value("tileSize", 256);
  const float scale = m["height"]["scale"].get<float>();
  const float offset = m["height"]["offset"].get<float>();

  for (const auto& t : m["tiles"]) {
    Tile tile{t["tx"].get<int>(), t["tz"].get<int>(), t.value("cover", "")};
    byKey_[key(tile.tx, tile.tz)] = int(tiles.size());
    tiles.push_back(tile);
  }
  if (m.contains("cover")) {
    coverSamples = m["cover"]["samples"].get<int>();
    coverStep = m["cover"]["step"].get<int>();
    for (const auto& c : m["cover"]["classes"]) coverClasses.push_back(c.get<std::string>());
  }

  // the coarse heights of every tile, in one file, in the manifest's tile order
  coarseSamples = m["coarse"]["samples"].get<int>();
  {
    auto bytes = readFile(root + m["coarse"]["file"].get<std::string>());
    const size_t per = size_t(coarseSamples) * coarseSamples;
    if (bytes.size() != per * 2 * tiles.size()) throw std::runtime_error("coarse.bin: unexpected size");
    coarse = decodeHeights(bytes.data(), per * tiles.size(), scale, offset);
  }

  // the backdrop: the hills and the sea bed for 40 km round, every 100 m, centred on the origin
  {
    backdropSamples = m["backdrop"]["samples"].get<int>();
    backdropSpacing = m["backdrop"]["spacing"].get<float>();
    auto bytes = readFile(root + m["backdrop"]["file"].get<std::string>());
    backdrop = decodeHeights(bytes.data(), size_t(backdropSamples) * backdropSamples, scale, offset);
    backdropHalf_ = (backdropSamples - 1) / 2.0f * backdropSpacing;
  }

  // (each file held in a variable: a loop over a member of a temporary would outlive it)
  const json roadsJson = readJson(root + m["roads"]["file"].get<std::string>());
  for (const auto& r : roadsJson["roads"]) roads.push_back({r["kind"].get<std::string>(), r.value("width", 4.0f), flatPoints(r["points"])});
  const json buildingsJson = readJson(root + m["buildings"]["file"].get<std::string>());
  for (const auto& b : buildingsJson["buildings"]) buildings.push_back({b["base"].get<float>(), b["top"].get<float>(), flatPoints(b["points"])});
  const json waterJson = readJson(root + m["water"]["file"].get<std::string>());
  for (const auto& w : waterJson["water"]) water.push_back({w["level"].get<float>(), flatPoints(w["points"])});
  std::printf("world: %zu tiles, %zu roads, %zu buildings, %zu water\n", tiles.size(), roads.size(), buildings.size(), water.size());
}

int World::tileAt(int tx, int tz) const {
  auto it = byKey_.find(key(tx, tz));
  return it == byKey_.end() ? -1 : it->second;
}

float World::groundHeight(float x, float z) const {
  const int tx = int(std::floor(x / tileSize)), tz = int(std::floor(z / tileSize));
  const int k = tileAt(tx, tz);
  if (k >= 0) {
    const float step = float(tileSize) / (coarseSamples - 1);
    const float fx = (x - tx * tileSize) / step, fz = (z - tz * tileSize) / step;
    const int i = std::min(int(fx), coarseSamples - 2), j = std::min(int(fz), coarseSamples - 2);
    const float u = fx - i, v = fz - j;
    const float* h = &coarse[size_t(k) * coarseSamples * coarseSamples];
    auto at = [&](int a, int b) { return h[b * coarseSamples + a]; };
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  }
  const float fx = (x + backdropHalf_) / backdropSpacing, fz = (z + backdropHalf_) / backdropSpacing;
  if (fx < 0 || fz < 0 || fx >= backdropSamples - 1 || fz >= backdropSamples - 1) return 0;
  const int i = int(fx), j = int(fz);
  const float u = fx - i, v = fz - j;
  auto at = [&](int a, int b) { return backdrop[size_t(b) * backdropSamples + a]; };
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}

float World::floorHeight(float x, float z) const { return std::max(groundHeight(x, z), seaLevel); }

const std::vector<uint8_t>& World::cover(int index) {
  auto it = cover_.find(index);
  if (it != cover_.end()) return it->second;
  std::vector<uint8_t> c;
  try {
    if (!tiles[index].coverFile.empty()) c = readFile(root_ + tiles[index].coverFile);
    if (c.size() != size_t(coverSamples) * coverSamples) c.clear();
  } catch (const std::exception&) {
    c.clear();
  }
  return cover_[index] = std::move(c);
}
