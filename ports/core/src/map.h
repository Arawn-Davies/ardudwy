// The corner map, as the web game's (src/ui/minimap.ts): north up, 400 m across, centred on you, round,
// with you as an arrow. The map itself is drawn from its shapes (mapshapes.h), or zoomed right out, or in a world
// baked without them, the web game's own drawing, baked on the computer (map.bin).
#pragma once
#include <functional>
#include <algorithm>
#include <memory>
#include <string>

#include "mapshapes.h"
#include "pack.h"

class MapView {
 public:
  /** Each world's `dir` holds map.json and map.bin. If the first's can't be read, nothing is drawn. */
  explicit MapView(const std::vector<Pack::Place>& worlds, const std::function<int(float, float)>& worldAt);
  ~MapView();
  /** Draw it `size` px across with its top right at (right, top), round (x, z), you facing `heading`. */
  void draw(int width, int height, float right, float top, float size, float x, float z, float heading);
  /**
   * The map in a rectangle (px, from the top left), `range` metres across its width, centred on (cx, cz);
   * round or square; you (at mx, mz, facing `heading`) as an arrow wherever you are on it.
   */
  void drawRect(int width, int height, float x0, float y0, float w, float h, bool round, float cx, float cz, float range, float mx, float mz, float heading);
  bool wooded(float x, float z, bool bare = false) const { return shapes_ && shapes_->wooded(x,z,bare); }
  bool ready() const { return texture_ != 0; }
  /** The world's size, metres (its longer side): how far the large map zooms out. 0 with no map. */
  float extent() const { return scale_ > 0 ? float(std::max(w_, h_)) / scale_ : 0; }

 private:
  /** Another world's picture added to this one's, where it stands. */
  static void uncoast(std::vector<unsigned char>& img, int w, int h, float scale, float x0, float z0, int world, const std::function<int(float, float)>& worldAt);
  void join(std::vector<unsigned char>& img, const Pack::Place& at, int world, const std::function<int(float, float)>& worldAt);
  unsigned texture_ = 0, program_ = 0, vao_ = 0, vbo_ = 0;
  int w_ = 0, h_ = 0;
  float scale_ = 1, x0_ = 0, z0_ = 0;
  std::unique_ptr<MapShapes> shapes_;
};
