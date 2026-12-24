// The web game's world, baked (ports/core/js/bake.ts): every mesh it would ever stream, with the rule
// for when each is drawn, read from the card as you come near and freed as you leave. A loader thread
// reads and inflates; the game thread only uploads and draws. Nothing of the world is built here.
#pragma once

#include <atomic>
#include <functional>
#include <condition_variable>
#include <cstdint>
#include <cmath>
#include <mutex>
#include <string>
#include <thread>
#include <unordered_set>
#include <vector>

#include <glm/glm.hpp>

#include "render.h"

struct PackBlock {
  uint64_t at = 0;
  uint32_t size = 0, raw = 0;  // deflated, inflated
  bool present() const { return raw > 0; }
};

struct PackMesh {
  std::string name;
  uint32_t vertices = 0, indices = 0, instances = 0;
  bool wide = false;
  PackBlock position, normal, colour, index, instance, tint;
  glm::vec3 origin{0}, extent{0};
  uint32_t hex = 0xffffff;
  float glow = 0;
  std::string look = "plain";  // what it's made of (src/world/materials.ts): its photo and detail, natively too
  mutable int lookId = -2;     // its index among the looks (-1 plain; -2 not looked up yet)
  bool twoSided = false;       // seen from either face (three.js's DoubleSide): drawn without culling
  glm::mat4 matrix{1};
  glm::vec3 lo{0}, hi{0};
  bool lod = false;
  glm::vec3 lodCentre{0};
  float lodFrom = 0, lodTo = 0;
  bool near = false;
  float nearX = 0, nearZ = 0, nearRange = 0;
  bool hidden = false;
};

struct PackUnit {
  enum Kind { Always, Chunk, StandIn } kind = Always;
  float x = 0, z = 0, range = 0;
  int standIn = -1;  // the coarse ground this chunk replaces
  int source = 0;    // which of the joined worlds it's from (Pack::Source)
  std::vector<PackMesh> meshes;  // (a newer pack's: only while the unit's loaded, from pack-meta.bin)
  bool lazy = false;              // its meshes in pack-meta.bin, read when it's loaded
  uint64_t metaAt = 0;
  uint32_t metaSize = 0;
};

/** A unit's meshes, inflated and ready to upload. */
struct LoadedUnit {
  int unit = -1;
  std::vector<Geometry> geometry;
  std::vector<Geometry> far;  // a cheap shape for far away (trees), or empty
  std::vector<std::vector<float>> instances, tints;
  std::vector<PackMesh> meshes;  // what they are (for a unit whose meshes are read when it's loaded)
};

class Pack {
 public:
  /** One of the worlds the map is made of: its folder, and how far its own metres are moved (whole sectors). */
  struct Place {
    std::string dir;
    float x = 0, z = 0;
    bool backdrop = true;  // whether its distant land is drawn (not one whose square lies in an earlier world's)
  };
  /** Each world's `dir` holds pack.json, pack.bin and floor.bin. Throws if they can't be read. */
  explicit Pack(const std::vector<Place>& worlds, std::function<void(float)> progress = {});
  ~Pack();
  const std::vector<PackUnit>& units() const { return units_; }
  /** Where you are: what's asked for is read, and handed back, nearest first. */
  void around(float x, float z);
  /** Ask for a unit's meshes (they come back through take()). */
  void request(int unit);
  /** Don't, after all (you've gone from there): whether it hadn't been read yet. */
  bool cancel(int unit);
  bool take(LoadedUnit& out);
  /** A unit loaded: its meshes kept with it (from `l`, for a unit whose meshes are read as it's loaded); on the
   * main thread, as it's uploaded. And let go again when it's freed. */
  void adopt(LoadedUnit& l);
  void forget(int unit);
  /** Load a unit now, on this thread (the start). */
  LoadedUnit loadNow(int unit);
  /** The web game's floor (decks included) at (x, z), or NaN off the tiles (or off the sectors held). */
  float floorAt(float x, float z) const;
  /** Whether the world is in sectors (sectors.json): its floor then comes and goes with them (addFloor, dropFloor). */
  bool sectored() const { return sectored_; }
  /** Which of the joined worlds has the tile at (x, z), or -1. */
  int worldAt(float x, float z) const {
    const int tx = int(std::floor(x / tileSize_)), tz = int(std::floor(z / tileSize_));
    if (lowOf_.empty() || tx < tx0_ || tz < tz0_ || tx >= tx0_ + tw_ || tz >= tz0_ + th_) return -1;
    return lowOf_[size_t(tz - tz0_) * tw_ + (tx - tx0_)];
  }
  /** A sector's tiles' floor (each floorSamples² u16, in the order given), held; or let go. */
  void addFloor(const std::vector<std::pair<int, int>>& tiles, const std::vector<uint16_t>& heights);
  void dropFloor(const std::vector<std::pair<int, int>>& tiles);
  std::string error() const;

 private:
  LoadedUnit load(int unit);
  /** A unit's meshes: those kept, or (a newer pack's) read from pack-meta.bin. */
  std::vector<PackMesh> meshesOf(int unit);
  void run();
  struct Source {
    Place at;
    std::vector<std::FILE*> parts;
    std::vector<uint64_t> partAt;
    std::FILE* meta = nullptr;  // pack-meta.bin (a newer pack's)
    size_t firstTile = 0;       // where its tiles start in the map's list of them
  };
  /** Distant land (mesh `m` of the world `source`, `position` its points) kept below the other worlds' ground. */
  void sinkBackdrop(const PackMesh& m, int source, std::vector<float>& position) const;
  void open(const Place& at, std::vector<std::pair<int, int>>& tiles, const std::function<void(float)>& progress);
  std::vector<uint8_t> inflate(const PackBlock& b, int source);

  std::vector<PackUnit> units_;
  // the floor
  float floorStep_ = 2, tileSize_ = 256, hScale_ = 1, hOffset_ = 0;
  int floorSamples_ = 0, tx0_ = 0, tz0_ = 0, tw_ = 0, th_ = 0;
  std::vector<int> tileIndex_;  // (tz - tz0) * tw + (tx - tx0) -> tile, or -1
  std::vector<uint16_t> floor_;
  // joined worlds: which is each tile's (by the grid above, or -1), its place in lows_, and the lowest ground of its
  // 64 m squares, 4 by 4 (floor-low.bin: ports/floorlow.mjs)
  std::vector<int> lowAt_;
  std::vector<int8_t> lowOf_;
  std::vector<uint16_t> lows_;
 public:
  /** Bytes of the 2 m floor held. */
  size_t floorBytes() const { return floor_.capacity() * 2; }
 private:
  std::vector<int> freeFloor_;  // slots in floor_ let go, to be used again
  bool sectored_ = false;
  // the loader
  std::mutex fileLock_;
  // pack.bin, in parts (pack.bin, pack.1.bin, ...) each under 4 GB: an SD card's FAT32 holds no bigger file.
  // Each part's first byte's place in the whole; a block never spans two.
  std::vector<Source> sources_;
  mutable std::mutex lock_;
  std::condition_variable wake_;
  std::unordered_set<int> todo_;
  std::vector<LoadedUnit> done_;
  size_t queuedBytes_ = 0;
  float aroundX_ = 0, aroundZ_ = 0;
  float awayFrom(int unit) const {
    const auto& u = units_[size_t(unit)];
    const float x = u.x - aroundX_, z = u.z - aroundZ_;
    return x * x + z * z;
  }
  std::string error_;
  std::atomic<bool> stop_{false};
  std::thread thread_;
};
