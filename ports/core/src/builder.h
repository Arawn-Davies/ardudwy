// Building the world's squares (roads, buildings, plants) on a thread of its own, with its own QuickJS
// runtime running the same shared code, so walking about never waits on it. The game thread asks for
// squares and uploads what comes back (GL calls stay on the game thread).
#pragma once

#include <condition_variable>
#include <cstdint>
#include <deque>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <utility>
#include <vector>

#include "geometry.h"
#include "script.h"
#include "world.h"

struct BuiltSquare {
  int cx = 0, cz = 0;
  Geometry roads, walls, roofs, glass, frames, doors;
  Plants trees, bushes;
  double ms = 0;  // how long it took
};

class Builder {
 public:
  /** `world` must outlive the builder (it's only read). The rest is handed to the shared code. */
  Builder(const World& world, std::string logicSource, std::string buildingsJson, std::vector<uint8_t> trees,
          std::vector<uint8_t> bushes, float squareSize);
  ~Builder();
  void request(int cx, int cz);
  /** A finished square, if there is one. */
  bool take(BuiltSquare& out);
  /** Set if the shared code failed on the builder's thread. */
  std::string error() const;

 private:
  void run();
  const World& world_;
  std::string logic_, buildings_;
  std::vector<uint8_t> trees_, bushes_;
  float size_;
  mutable std::mutex lock_;
  std::condition_variable wake_;
  std::deque<std::pair<int, int>> todo_;
  std::deque<BuiltSquare> done_;
  std::string error_;
  bool stop_ = false;
  std::thread thread_;
};
