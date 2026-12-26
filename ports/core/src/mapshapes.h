// The map drawn from its own shapes, sharp at any zoom, as the web game's large map close in: map-shapes.bin, baked
// in square cells (ports/core/js/mapVector.ts), each read as it's first looked at. map.bin's picture is under it (past
// the tiles, and until a cell's read) and is all there is zoomed right out, or in a world baked without the shapes.
#pragma once
#include "pack.h"
#include <cstdint>
#include <cstdio>
#include <string>
#include <unordered_map>
#include <vector>

/** The whole region's picture (map.bin): its texture, and where it lies. */
struct MapPicture {
  unsigned texture = 0;
  int w = 0, h = 0;
  float scale = 1, x0 = 0, z0 = 0;  // px a metre; the world's place of its top left
};

class MapShapes {
 public:
  explicit MapShapes(const std::vector<Pack::Place>& worlds);
  ~MapShapes();
  bool wooded(float x, float z, bool bare = false) const;
  /**
   * The map centred on (cx, cz), `range` metres across, as a texture `w` x `h` px (the caller's own, by `target`: 0 the
   * corner map, 1 the large), its lines drawn for a screen of scale `s`. 0 if it can't be: no shapes, or too far out.
   */
  unsigned draw(int target, float cx, float cz, float range, int w, int h, float s, const MapPicture& under);

 private:
  static constexpr int FILLS = 7, LINES = 6;  // layers, as mapVector.ts's
  struct Entry {
    uint64_t at = 0;
    uint32_t size = 0, raw = 0;
    int cx = 0, cz = 0;
    std::FILE* file = nullptr;  // its world's map-shapes.bin
    unsigned vbo = 0, fills = 0, lines = 0;  // (0: not read)
    uint32_t fillAt[FILLS + 1] = {}, lineAt[LINES + 1] = {}, linesFrom = 0;
    std::vector<int16_t> woods, bare;  // retained only while the map cell is resident
    uint64_t used = 0;
  };
  struct Level {
    float cell = 0, to = 0;
    std::unordered_multimap<int64_t, Entry> cells;  // (a square two joined worlds have: both)
  };
  struct Target {
    unsigned drawn = 0, resolved = 0, colour = 0, texture = 0;
    int w = 0, h = 0;
    float cx = 0, cz = 0, range = 0;
    bool whole = false;  // every cell in it was read when it was drawn
  };
  void read(Entry& e);
  void letGo(Entry& e);
  void size(Target& t, int w, int h);

  std::vector<std::FILE*> files_;
  std::vector<Level> levels_;
  Target targets_[2];
  unsigned fill_ = 0, line_ = 0, picture_ = 0, empty_ = 0;
  uint64_t draws_ = 0;
  int held_ = 0;
};
