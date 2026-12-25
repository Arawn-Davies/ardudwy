#include "pack.h"
#include "files.h"

#include <cmath>
#include <algorithm>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <limits>
#include <sstream>
#include <stdexcept>

#include "json.hpp"
#include <zlib.h>

#include "geometry.h"

#ifdef __SWITCH__
#include <switch.h>
#endif

using nlohmann::json;

namespace {

PackBlock block(const json& m, const char* name) {
  PackBlock b;
  if (!m.contains(name)) return b;
  const auto& a = m[name];
  b.at = a[0].get<uint64_t>();
  b.size = a[1].get<uint32_t>();
  b.raw = a[2].get<uint32_t>();
  return b;
}

glm::vec3 vec3(const json& a) { return glm::vec3(a[0].get<float>(), a[1].get<float>(), a[2].get<float>()); }

float number(const json& v) {
  // JSON has no Infinity: the bake writes it as null
  return v.is_null() ? std::numeric_limits<float>::infinity() : v.get<float>();
}

PackMesh meshOf(const json& m) {
    PackMesh pm;
    pm.name = m.value("name", "");
    pm.vertices = m["vertices"].get<uint32_t>();
    pm.indices = m["indices"].get<uint32_t>();
    pm.instances = m.value("instances", 0u);
    pm.wide = m.value("wide", false);
    pm.position = block(m, "position");
    pm.normal = block(m, "normal");
    pm.colour = block(m, "colour");
    pm.index = block(m, "index");
    pm.instance = block(m, "instance");
    pm.tint = block(m, "tint");
    pm.origin = vec3(m["origin"]);
    pm.extent = vec3(m["extent"]);
    pm.hex = m["hex"].get<uint32_t>();
    pm.glow = m.value("glow", 0.0f);
    pm.look = m.value("look", std::string("plain"));
    pm.twoSided = m.value("twoSided", false);
    const auto& mat = m["matrix"];
    for (int k = 0; k < 16; k++) pm.matrix[k / 4][k % 4] = mat[k].get<float>();
    pm.lo = vec3(m["lo"]);
    pm.hi = vec3(m["hi"]);
    if (m.contains("lod")) {
      const auto& l = m["lod"];
      pm.lod = true;
      pm.lodCentre = glm::vec3(l[0].get<float>(), l[1].get<float>(), l[2].get<float>());
      pm.lodFrom = number(l[3]);
      pm.lodTo = number(l[4]);
    }
    if (m.contains("near")) {
      const auto& n = m["near"];
      pm.near = true;
      pm.nearX = n[0].get<float>();
      pm.nearZ = n[1].get<float>();
      pm.nearRange = n[2].get<float>();
    }
    pm.hidden = m.value("hidden", false);
  return pm;
}

/** A joined world's mesh, where that world stands. */
PackMesh moved(PackMesh m, const Pack::Place& at) {
  const glm::vec3 by(at.x, 0, at.z);
  m.matrix[3] += glm::vec4(by, 0);
  m.lo += by;
  m.hi += by;
  m.lodCentre += by;
  m.nearX += at.x;
  m.nearZ += at.z;
  return m;
}

}  // namespace

Pack::Pack(const std::vector<Place>& worlds, std::function<void(float)> progress) {
  std::vector<std::pair<int, int>> tiles;
  for (size_t k = 0; k < worlds.size(); k++)
    open(worlds[k], tiles, [&](float part) {
      if (progress) progress((float(k) + part) / float(worlds.size()));
    });
  int x0 = 1 << 30, z0 = 1 << 30, x1 = -(1 << 30), z1 = -(1 << 30);
  for (const auto& [tx, tz] : tiles) {
    x0 = std::min(x0, tx);
    x1 = std::max(x1, tx);
    z0 = std::min(z0, tz);
    z1 = std::max(z1, tz);
  }
  tx0_ = x0;
  tz0_ = z0;
  tw_ = x1 - x0 + 1;
  th_ = z1 - z0 + 1;
  tileIndex_.assign(size_t(tw_) * th_, -1);
  // a world in sectors: each sector's floor added as it's held (addFloor), not the whole map's read now
  if (!sectored_)
    for (size_t k = 0; k < tiles.size(); k++) tileIndex_[size_t(tiles[k].second - tz0_) * tw_ + (tiles[k].first - tx0_)] = int(k);
  if (sources_.size() > 1) {
    lowAt_.assign(tileIndex_.size(), -1);
    lowOf_.assign(tileIndex_.size(), -1);
    size_t first = 0;
    for (size_t k = 0; k < sources_.size(); k++) {
      const size_t end = k + 1 < sources_.size() ? sources_[k + 1].firstTile : tiles.size();
      std::vector<uint16_t> low((end - first) * 16);
      std::ifstream f(filePath(worlds[k].dir + "floor-low.bin"), std::ios::binary);
      const bool known = bool(f.read(reinterpret_cast<char*>(low.data()), std::streamsize(low.size() * 2)));
      for (size_t t = first; t < end; t++) {
        const size_t c = size_t(tiles[t].second - tz0_) * tw_ + (tiles[t].first - tx0_);
        if (known) lowAt_[c] = int(lows_.size() / 16 + (t - first));
        lowOf_[c] = int8_t(k);
      }
      if (!known) {
        std::printf("joined: no floor-low.bin in %s (the other worlds' distant land may cover its ground)\n", worlds[k].dir.c_str());
        low.clear();
      }
      lows_.insert(lows_.end(), low.begin(), low.end());
      first = end;
    }
  }
  size_t meshes = 0;
  for (const auto& u : units_) meshes += u.meshes.size();
  std::printf("pack: %zu units, %zu meshes, %zu worlds\n", units_.size(), meshes, sources_.size());
  thread_ = std::thread(&Pack::run, this);
}

void Pack::open(const Place& at, std::vector<std::pair<int, int>>& tiles, const std::function<void(float)>& progress) {
  const std::string& dir = at.dir;
  const int source = int(sources_.size()), first = int(units_.size());
  sources_.push_back({at, {}, {}, nullptr, tiles.size()});
  Source& src = sources_.back();
  std::ifstream f(filePath(dir + "pack.json"), std::ios::binary);
  if (!f) throw std::runtime_error("can't read " + dir + "pack.json");
  // Consume each compact v3 row as it closes. Keep the header and legacy
  // object rows, but never build a second copy of the whole county's index.
  f.seekg(0, std::ios::end);
  const auto bytes = f.tellg();
  f.seekg(0);
  bool inUnits = false;
  using Event = json::parse_event_t;
  const json j = json::parse(f, [&](int depth, Event event, json& u) {
    if (depth == 1 && event == Event::key) inUnits = u == "units";
    if (inUnits && depth == 2 && event == Event::array_end) {
      if (u.size() != 7) throw std::runtime_error("pack.json: bad unit row");
      PackUnit unit;
      const int kind = u[0].get<int>();
      unit.kind = kind == 1 ? PackUnit::Chunk : kind == 2 ? PackUnit::StandIn : PackUnit::Always;
      unit.source = source;
      unit.x = u[1].get<float>() + at.x;
      unit.z = u[2].get<float>() + at.z;
      unit.range = number(u[3]);
      unit.standIn = u[4].get<int>() < 0 ? -1 : u[4].get<int>() + first;
      unit.lazy = true;
      unit.metaAt = u[5].get<uint64_t>();
      unit.metaSize = u[6].get<uint32_t>();
      units_.push_back(std::move(unit));
      if (progress && units_.size() % 65536 == 0 && bytes > 0) progress(float(f.tellg()) / float(bytes));
      return false;
    }
    return true;
  });
  const int version = j.value("version", 0);
  if (version != 2 && version != 3) throw std::runtime_error("pack.json: an older bake; bake the world again");
  if (version == 3) src.meta = openFile(dir + j["meta"].get<std::string>(), "rb");
  for (const auto& u : version == 2 ? j["units"] : json::array()) {
    PackUnit unit;
    const std::string kind = u["kind"].get<std::string>();
    unit.kind = kind == "chunk" ? PackUnit::Chunk : kind == "standin" ? PackUnit::StandIn : PackUnit::Always;
    unit.x = u.value("x", 0.0f);
    unit.z = u.value("z", 0.0f);
    unit.range = u.value("range", 0.0f);
    unit.standIn = u.contains("standIn") && !u["standIn"].is_null() ? u["standIn"].get<int>() : -1;
    unit.source = source;
    unit.x += at.x;
    unit.z += at.z;
    if (unit.standIn >= 0) unit.standIn += first;
    for (const auto& m : u["meshes"]) unit.meshes.push_back(moved(meshOf(m), at));
    units_.push_back(std::move(unit));
  }

  // the floor: one grid per tile, in the order the bake lists them
  const auto& fl = j["floor"];
  floorStep_ = fl["step"].get<float>();
  floorSamples_ = fl["samples"].get<int>();
  tileSize_ = fl["tileSize"].get<float>();
  hScale_ = fl["height"]["scale"].get<float>();
  hOffset_ = fl["height"]["offset"].get<float>();
  const int ox = int(std::lround(at.x / tileSize_)), oz = int(std::lround(at.z / tileSize_));
  if (float(ox) * tileSize_ != at.x || float(oz) * tileSize_ != at.z) throw std::runtime_error(dir + ": a joined world must be moved by whole tiles");
  const size_t before = tiles.size();
  for (const auto& t : fl["tiles"]) tiles.emplace_back(t[0].get<int>() + ox, t[1].get<int>() + oz);
  const bool sectored = std::ifstream(filePath(dir + "sectors.json")).good();
  if (source == 0) sectored_ = sectored;
  else if (!sectored || !sectored_) throw std::runtime_error(dir + ": only worlds in sectors can be joined");
  if (!sectored_) {
    std::ifstream ff(filePath(dir + fl["file"].get<std::string>()), std::ios::binary);
    floor_.resize((tiles.size() - before) * size_t(floorSamples_) * size_t(floorSamples_));
    if (!ff.read(reinterpret_cast<char*>(floor_.data()), std::streamsize(floor_.size() * 2))) throw std::runtime_error("can't read the floor");
  }

  // the blocks, in one file or in parts (a big world's: "parts" lists each and where it starts)
  if (j.contains("parts")) {
    for (const auto& p : j["parts"]) {
      src.parts.push_back(openFile(dir + p["file"].get<std::string>(), "rb"));
      src.partAt.push_back(p["at"].get<uint64_t>());
      if (!src.parts.back()) throw std::runtime_error("can't read " + dir + p["file"].get<std::string>());
    }
  } else {
    src.parts.push_back(openFile(dir + "pack.bin", "rb"));
    src.partAt.push_back(0);
    if (!src.parts.back()) throw std::runtime_error("can't read " + dir + "pack.bin");
  }
}

Pack::~Pack() {
  {
    // under the lock, so the loader can't check stop_, miss this and then sleep for ever (a hang on quitting)
    std::lock_guard<std::mutex> g(lock_);
    stop_ = true;
  }
  wake_.notify_all();
  if (thread_.joinable()) thread_.join();
  for (Source& s : sources_) {
    for (std::FILE* p : s.parts)
      if (p) std::fclose(p);
    if (s.meta) std::fclose(s.meta);
  }
}

void Pack::addFloor(const std::vector<std::pair<int, int>>& tiles, const std::vector<uint16_t>& heights) {
  const size_t per = size_t(floorSamples_) * floorSamples_;
  for (size_t i = 0; i < tiles.size() && (i + 1) * per <= heights.size(); i++) {
    const auto [tx, tz] = tiles[i];
    if (tx < tx0_ || tz < tz0_ || tx >= tx0_ + tw_ || tz >= tz0_ + th_) continue;
    int& at = tileIndex_[size_t(tz - tz0_) * tw_ + (tx - tx0_)];
    if (at < 0) {
      if (!freeFloor_.empty()) {
        at = freeFloor_.back();
        freeFloor_.pop_back();
      } else {
        at = int(floor_.size() / per);
        floor_.resize(floor_.size() + per);
      }
    }
    std::copy(heights.begin() + long(i * per), heights.begin() + long((i + 1) * per), floor_.begin() + long(size_t(at) * per));
  }
}

void Pack::dropFloor(const std::vector<std::pair<int, int>>& tiles) {
  for (const auto& [tx, tz] : tiles) {
    if (tx < tx0_ || tz < tz0_ || tx >= tx0_ + tw_ || tz >= tz0_ + th_) continue;
    int& at = tileIndex_[size_t(tz - tz0_) * tw_ + (tx - tx0_)];
    if (at >= 0) freeFloor_.push_back(at);
    at = -1;
  }
}

float Pack::floorAt(float x, float z) const {
  const int tx = int(std::floor(x / tileSize_)), tz = int(std::floor(z / tileSize_));
  if (tx < tx0_ || tz < tz0_ || tx >= tx0_ + tw_ || tz >= tz0_ + th_) return std::numeric_limits<float>::quiet_NaN();
  const int k = tileIndex_[size_t(tz - tz0_) * tw_ + (tx - tx0_)];
  if (k < 0) return std::numeric_limits<float>::quiet_NaN();
  const float fx = (x - tx * tileSize_) / floorStep_, fz = (z - tz * tileSize_) / floorStep_;
  const int n = floorSamples_;
  const int i = std::min(int(fx), n - 2), j = std::min(int(fz), n - 2);
  const float u = fx - i, v = fz - j;
  const uint16_t* g = &floor_[size_t(k) * n * n];
  auto h = [&](int a, int b) { return g[b * n + a] * hScale_ + hOffset_; };
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
}

std::vector<uint8_t> Pack::inflate(const PackBlock& b, int source) {
  std::vector<uint8_t> z(b.size), out(b.raw);
  {
    std::lock_guard<std::mutex> g(fileLock_);
    // (the part it's in: the last starting at or before it)
    const Source& from = sources_[size_t(source)];
    size_t k = from.partAt.size() - 1;
    while (k > 0 && from.partAt[k] > b.at) k--;
    std::FILE* file = from.parts[k];
    const uint64_t at = b.at - from.partAt[k];
#ifdef _WIN32
    _fseeki64(file, int64_t(at), SEEK_SET);
#else
    fseeko(file, off_t(at), SEEK_SET);
#endif
    if (std::fread(z.data(), 1, z.size(), file) != z.size()) throw std::runtime_error("pack.bin: short read");
  }
  uLongf len = b.raw;
  if (uncompress(out.data(), &len, z.data(), b.size) != Z_OK || len != b.raw) throw std::runtime_error("pack.bin: bad block");
  return out;
}

std::vector<PackMesh> Pack::meshesOf(int unit) {
  const PackUnit& u = units_[size_t(unit)];
  if (!u.lazy) return u.meshes;
  const Source& from = sources_[size_t(u.source)];
  std::string text(u.metaSize, '\0');
  {
    std::lock_guard<std::mutex> g(fileLock_);
#ifdef _WIN32
    _fseeki64(from.meta, int64_t(u.metaAt), SEEK_SET);
#else
    fseeko(from.meta, off_t(u.metaAt), SEEK_SET);
#endif
    if (std::fread(text.data(), 1, text.size(), from.meta) != text.size()) throw std::runtime_error("pack-meta.bin: short read");
  }
  std::vector<PackMesh> out;
  for (const auto& m : json::parse(text)) {
    out.push_back(moved(meshOf(m), from.at));
    if (!from.at.backdrop && out.back().name.rfind("backdrop", 0) == 0) out.pop_back();
  }
  return out;
}

void Pack::adopt(LoadedUnit& l) {
  PackUnit& u = units_[size_t(l.unit)];
  if (u.lazy) u.meshes = std::move(l.meshes);
}

void Pack::forget(int unit) {
  PackUnit& u = units_[size_t(unit)];
  if (u.lazy) std::vector<PackMesh>().swap(u.meshes);
}

// The original packs retain the ordered 24-vertex boxes from buildBarbedWire,
// but discard THREE.LineSegments. Rebuild the strands in the post mesh so
// both old and new worlds draw them without another material or draw call.
static void addFenceWire(Geometry& g) {
  const size_t n = g.v.size();
  if (n % 24 || g.i.size() != n / 24 * 36) return;
  glm::vec3 prev(0);
  for (size_t i = 0; i < n; i += 24) {
    glm::vec3 centre(0);
    for (size_t j = i; j < i + 24; ++j) {
      const auto& v = g.v[j];
      centre += glm::vec3(v.x, v.y, v.z);
    }
    centre /= 24.f;
    const glm::vec3 d = centre - prev;
    const float span = std::hypot(d.x, d.z);
    // The source rounds segment length / 2.5 to a post count. Skip
    // repeated endpoints and gaps between independent runs in the tile.
    if (i && span > 0.08f && span < 3.77f) {
      const glm::vec3 side = glm::normalize(glm::vec3(-d.z, 0, d.x));
      const glm::vec3 up = glm::normalize(glm::cross(side, d));
      for (float y : {-0.10f, 0.25f, 0.60f}) {
        const auto base = uint32_t(g.v.size());
        for (glm::vec3 end : {prev, centre})
          for (glm::vec3 normal : {up, side, -up, -side}) {
            const glm::vec3 p = end + glm::vec3(0, y, 0) + normal * 0.012f;
            g.v.push_back({p.x, p.y, p.z, normal.x, normal.y, normal.z, 0.14f, 0.15f, 0.15f});
          }
        for (uint32_t k = 0; k < 4; ++k) {
          const auto a = base + k, b = base + (k + 1) % 4;
          g.i.insert(g.i.end(), {a, b, a + 4, b, b + 4, a + 4});
        }
      }
    }
    prev = centre;
  }
}

void Pack::sinkBackdrop(const PackMesh& m, int source, std::vector<float>& position) const {
  constexpr float SQUARE = 64, CLEARANCE = 5;  // (the pipeline's own, backdrop.py)
  if (lows_.empty() || position.size() < 6) return;
  const float reach = std::max(std::fabs(position[3] - position[0]), std::fabs(position[5] - position[2]));  // a cell of the grid
  for (size_t i = 0; i + 2 < position.size(); i += 3) {
    const glm::vec4 p = m.matrix * glm::vec4(position[i], position[i + 1], position[i + 2], 1);
    float low = std::numeric_limits<float>::infinity();
    const int x1 = int(std::floor((p.x + reach) / SQUARE)), z1 = int(std::floor((p.z + reach) / SQUARE));
    for (int z = int(std::floor((p.z - reach) / SQUARE)); z <= z1; z++)
      for (int x = int(std::floor((p.x - reach) / SQUARE)); x <= x1; x++) {
        const int tx = int(std::floor(float(x) / 4)), tz = int(std::floor(float(z) / 4));
        if (tx < tx0_ || tz < tz0_ || tx >= tx0_ + tw_ || tz >= tz0_ + th_) continue;
        const size_t c = size_t(tz - tz0_) * tw_ + (tx - tx0_);
        if (lowAt_[c] < 0 || lowOf_[c] == source) continue;
        low = std::min(low, lows_[size_t(lowAt_[c]) * 16 + size_t(z - tz * 4) * 4 + size_t(x - tx * 4)] * hScale_ + hOffset_);
      }
    if (p.y > low - CLEARANCE) position[i + 1] -= p.y - (low - CLEARANCE);
  }
}

LoadedUnit Pack::load(int unit) {
  LoadedUnit out;
  out.unit = unit;
  out.meshes = meshesOf(unit);
  for (const PackMesh& m : out.meshes) {
    Arrays a;
    const size_t n = m.vertices;
    // every block the size its mesh says, or the bake doesn't match this build: an error, not a read past the end
    auto need = [&](const std::vector<uint8_t>& b, size_t bytes, const char* what) {
      if (b.size() < bytes) throw std::runtime_error(std::string("pack.bin: bad block (") + what + " of " + m.name + ")");
    };
    if (!m.normal.present()) throw std::runtime_error("pack.bin: bad block (no normals for " + m.name + ")");
    const std::vector<uint8_t> p = inflate(m.position, units_[size_t(unit)].source);
    need(p, n * 6, "positions");
    const uint16_t* pq = reinterpret_cast<const uint16_t*>(p.data());
    a.position.resize(n * 3);
    for (size_t i = 0; i < n * 3; i++) a.position[i] = m.origin[int(i % 3)] + pq[i] / 65535.0f * m.extent[int(i % 3)];
    if (m.name.rfind("backdrop", 0) == 0) sinkBackdrop(m, units_[size_t(unit)].source, a.position);
    const std::vector<uint8_t> q = inflate(m.normal, units_[size_t(unit)].source);
    need(q, n * 4, "normals");
    a.normal.resize(n * 3);
    for (size_t i = 0; i < n; i++)
      for (int k = 0; k < 3; k++) a.normal[i * 3 + k] = int8_t(q[i * 4 + k]) / 127.0f;
    if (m.colour.present()) {
      const std::vector<uint8_t> c = inflate(m.colour, units_[size_t(unit)].source);
      need(c, n * 4, "colours");
      a.colour.resize(n * 3);
      for (size_t i = 0; i < n; i++)
        for (int k = 0; k < 3; k++) a.colour[i * 3 + k] = c[i * 4 + k] / 255.0f;
      // the bytes to spare: a skin and a height above the ground, or a window's width (src/world/skins.ts skinCode);
      // nothing in a pack baked before them. Where some of a mesh has a scan, the rest is plain paint (skin 0, which
      // laySkin leaves alone), as in the browser: a canopy's posts wore the wall look's photograph of mossy stone
      for (size_t i = 0; i < n; i++) {
        const int extra = c[i * 4 + 3];
        if (!extra) continue;
        if (a.code.empty()) a.code.assign(n, m.glow > 0 ? 0.0f : 2.5f);
        a.code[i] = m.glow > 0 ? 1.0f + float(extra) / 256.0f : 2.0f + float(extra) * 128.0f + float(uint8_t(q[i * 4 + 3]) & 127) + 0.5f;
      }
    }
    if (m.index.present()) {
      const std::vector<uint8_t> ix = inflate(m.index, units_[size_t(unit)].source);
      need(ix, size_t(m.indices) * (m.wide ? 4 : 2), "indices");
      a.index.resize(m.indices);
      if (m.wide) std::memcpy(a.index.data(), ix.data(), size_t(m.indices) * 4);
      else
        for (uint32_t i = 0; i < m.indices; i++) a.index[i] = reinterpret_cast<const uint16_t*>(ix.data())[i];
    }
    out.geometry.push_back(fromArrays(a, m.hex, m.glow));
    if (m.name.rfind("barriers:barbed:", 0) == 0) addFenceWire(out.geometry.back());
    // terrain grids (the tiles, the backdrop): their coarser versions for far away, made here off the main thread
    if (!m.instance.present() && (m.name.rfind("tile", 0) == 0 || units_[size_t(unit)].kind == PackUnit::Always)) addGridLods(out.geometry.back());
    std::vector<float> inst, tint;
    if (m.instance.present()) {
      const std::vector<uint8_t> b = inflate(m.instance, units_[size_t(unit)].source);
      need(b, size_t(m.instances) * 64, "instances");
      inst.assign(reinterpret_cast<const float*>(b.data()), reinterpret_cast<const float*>(b.data()) + size_t(m.instances) * 16);
      if (m.tint.present()) {
        const std::vector<uint8_t> t = inflate(m.tint, units_[size_t(unit)].source);
        need(t, size_t(m.instances) * 4, "tints");
        tint.resize(size_t(m.instances) * 3);
        for (size_t i = 0; i < m.instances; i++)
          for (int k = 0; k < 3; k++) tint[i * 3 + k] = t[i * 4 + k] / 255.0f;
      } else
        tint.assign(size_t(m.instances) * 3, 1.0f);
    }
    // trees: a cheap shape for far off, as BOTW-era engines draw distant forest
    out.far.push_back(!inst.empty() && m.name.rfind("vegetation:trees", 0) == 0 ? farShape(out.geometry.back()) : Geometry{});
    out.instances.push_back(std::move(inst));
    out.tints.push_back(std::move(tint));
  }
  return out;
}

LoadedUnit Pack::loadNow(int unit) { return load(unit); }

void Pack::around(float x, float z) {
  std::lock_guard<std::mutex> g(lock_);
  aroundX_ = x;
  aroundZ_ = z;
}

void Pack::request(int unit) {
  {
    std::lock_guard<std::mutex> g(lock_);
    todo_.insert(unit);
  }
  wake_.notify_one();
}

bool Pack::cancel(int unit) {
  std::lock_guard<std::mutex> g(lock_);
  return todo_.erase(unit) > 0;
}

// Bound the decoded backlog by payload as well as count. A single
// oversize unit may finish, then the worker sleeps until uploads catch up.
static size_t payload(const LoadedUnit& u) {
  size_t bytes = 0;
  for (const auto* list : {&u.geometry, &u.far})
    for (const auto& g : *list) bytes += g.v.capacity() * sizeof(Vertex) + g.i.capacity() * sizeof(uint32_t);
  for (const auto* list : {&u.instances, &u.tints})
    for (const auto& v : *list) bytes += v.capacity() * sizeof(float);
  return bytes;
}

bool Pack::take(LoadedUnit& out) {
  std::lock_guard<std::mutex> g(lock_);
  if (done_.empty()) return false;
  const auto next = std::min_element(done_.begin(), done_.end(), [this](const LoadedUnit& a, const LoadedUnit& b) { return awayFrom(a.unit) < awayFrom(b.unit); });
  queuedBytes_ -= payload(*next);
  out = std::move(*next);
  if (&*next != &done_.back()) *next = std::move(done_.back());
  done_.pop_back();
  wake_.notify_one();
  return true;
}

std::string Pack::error() const {
  std::lock_guard<std::mutex> g(lock_);
  return error_;
}

void Pack::run() {
#ifdef __SWITCH__
  // a core of its own (Horizon never moves threads, nor shares a core between equal priorities)
  svcSetThreadCoreMask(threadGetCurHandle(), 2, 1u << 2);
  svcSetThreadPriority(threadGetCurHandle(), 0x2D);
#endif
  for (;;) {
    int unit;
    {
      std::unique_lock<std::mutex> g(lock_);
      wake_.wait(g, [this] { return stop_.load() || (!todo_.empty() && done_.size() < 32 && queuedBytes_ < 16 * 1024 * 1024); });
      if (stop_) return;
      // (nearest first: in the pack's order, a jump's far hills came in before the road you'd landed on)
      const auto next = std::min_element(todo_.begin(), todo_.end(), [this](int a, int b) { return awayFrom(a) < awayFrom(b); });
      unit = *next;
      todo_.erase(next);
    }
    try {
      LoadedUnit u = load(unit);
      std::lock_guard<std::mutex> g(lock_);
      queuedBytes_ += payload(u);
      done_.push_back(std::move(u));
    } catch (const std::exception& e) {
      std::lock_guard<std::mutex> g(lock_);
      error_ = e.what();
      return;
    }
  }
}
