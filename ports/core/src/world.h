// The ground before the web game's own has come: the pipeline's coarse heights (every tile, 4 m) and
// the backdrop, in world metres (x east, z south, y up). Everything in the world itself, and the
// detailed ground, comes from the web game's loader (src/shared/portWorld.ts, through builder.*).
#pragma once

#include <cstdint>
#include <string>
#include <unordered_map>
#include <vector>


struct Tile {
  int tx, tz;
};

class World {
 public:
  /** Load the coarse heights and the backdrop from `root` (a path ending in '/'). Throws on failure. */
  explicit World(const std::string& root);

  /** Ground height at (x, z): the tiles' coarse heights where there are tiles, else the backdrop. */
  float groundHeight(float x, float z) const;
  /** As groundHeight, but never below the sea. */
  float floorHeight(float x, float z) const;

  float seaLevel = 0.4f;  // from the shared look (src/shared/look.ts), set by the app
  int tileSize = 256;
  int coarseSamples = 65;  // per tile side, every 4 m
  std::vector<Tile> tiles;
  std::vector<float> coarse;  // every tile's heights, tile after tile, coarseSamples^2 each
  int backdropSamples = 0;
  float backdropSpacing = 100;
  std::vector<float> backdrop;

  /** The index of the tile at grid (tx, tz), or -1. */
  int tileAt(int tx, int tz) const;

 private:
  std::string root_;
  std::unordered_map<int64_t, int> byKey_;
  float backdropHalf_ = 0;
};
