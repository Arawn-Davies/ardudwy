// The world as the pipeline writes it (public/world/): terrain heights, land cover, roads, buildings
// and water, in world metres (x east, z south, y up), the same as the web game.
#pragma once

#include <cstdint>
#include <string>
#include <unordered_map>
#include <vector>


struct Tile {
  int tx, tz;
  std::string coverFile;  // land-cover classes, read when the tile comes into range
};

struct Road {
  std::string kind;
  float width;
  std::vector<float> points;  // x, z, x, z, ...
};

struct Building {
  float base, top;
  std::vector<float> points;  // the outline, x, z, ... (not closed)
};

struct Water {
  float level;
  std::vector<float> points;
};

class World {
 public:
  /** Load everything but the per-tile land cover from `root` (a path ending in '/'). Throws on failure. */
  explicit World(const std::string& root);

  /** Ground height at (x, z): the tiles' coarse heights where there are tiles, else the backdrop. */
  float groundHeight(float x, float z) const;
  /** As groundHeight, but never below the sea. */
  float floorHeight(float x, float z) const;

  /** The land-cover classes of tile `index` (129 x 129, every 2 m), loaded on first use; empty if missing. */
  const std::vector<uint8_t>& cover(int index);

  float seaLevel = 0.4f;  // from the shared look (src/shared/look.ts), set by the app
  int tileSize = 256;
  int coarseSamples = 65;  // per tile side, every 4 m
  int coverSamples = 129;
  int coverStep = 2;
  std::vector<std::string> coverClasses;
  std::vector<Tile> tiles;
  std::vector<float> coarse;  // every tile's heights, tile after tile, coarseSamples^2 each
  int backdropSamples = 0;
  float backdropSpacing = 100;
  std::vector<float> backdrop;
  std::vector<Road> roads;
  std::vector<Building> buildings;
  std::vector<Water> water;

  /** The index of the tile at grid (tx, tz), or -1. */
  int tileAt(int tx, int tz) const;

 private:
  std::string root_;
  std::unordered_map<int64_t, int> byKey_;
  std::unordered_map<int, std::vector<uint8_t>> cover_;
  float backdropHalf_ = 0;
};
