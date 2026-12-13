// The world thread: the web game's world (src/shared/portWorld.ts) loaded and streamed in a QuickJS
// runtime of its own, so the game thread never waits on it. The game thread says where you are and
// takes what changed (meshes to upload, free, show or hide) and the ground round you, and does only
// the GL work.
#pragma once

#include <atomic>
#include <condition_variable>
#include <deque>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "script.h"

/** The web game's ground round you: n x n heights from (x0, z0), `step` metres apart. */
struct FloorPatch {
  float x0 = 0, z0 = 0, step = 1;
  int n = 0;
  std::vector<float> h;
  /** The height at (x, z), or NaN outside the patch. */
  float at(float x, float z) const;
};

struct WorldUpdate {
  MirrorChanges changes;
  FloorPatch floor;  // n == 0: unchanged
};

class Builder {
 public:
  Builder(std::string logicSource, std::string root, float x, float z);
  ~Builder();
  /** Where you are now (the world streams round it). */
  void viewer(float x, float z);
  /** The next batch of changes, if there is one. */
  bool take(WorldUpdate& out);
  bool ready() const { return ready_; }
  std::string error() const;

 private:
  void run();
  std::string logic_, root_;
  std::atomic<float> x_, z_;
  std::atomic<bool> ready_{false}, stop_{false};
  mutable std::mutex lock_;
  std::condition_variable wake_;
  std::deque<WorldUpdate> done_;
  std::string error_;
  std::thread thread_;
};
