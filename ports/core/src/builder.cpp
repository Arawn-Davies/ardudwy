#include "builder.h"

#ifdef __SWITCH__
#include <switch.h>
#endif

#include <chrono>
#include <cmath>
#include <cstdio>
#include <limits>
#include <stdexcept>

namespace {

constexpr int FLOOR_N = 257;       // the ground round you: 256 m square...
constexpr float FLOOR_STEP = 1.0f;  // ...every metre, as the web game's detailed tiles
constexpr float FLOOR_REFRESH = 48;  // metres moved before it's fetched again
constexpr auto SYNC_EVERY = std::chrono::milliseconds(100);

}  // namespace

float FloorPatch::at(float x, float z) const {
  if (n < 2) return std::numeric_limits<float>::quiet_NaN();
  const float fx = (x - x0) / step, fz = (z - z0) / step;
  if (fx < 0 || fz < 0 || fx >= n - 1 || fz >= n - 1) return std::numeric_limits<float>::quiet_NaN();
  const int i = int(fx), j = int(fz);
  const float u = fx - i, v = fz - j;
  auto g = [&](int a, int b) { return h[size_t(b) * n + a]; };
  return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
}

Builder::Builder(std::string logicSource, std::string root, float x, float z)
    : logic_(std::move(logicSource)), root_(std::move(root)), x_(x), z_(z), thread_(&Builder::run, this) {}

Builder::~Builder() {
  stop_ = true;
  wake_.notify_all();
  thread_.join();
}

void Builder::viewer(float x, float z) {
  x_ = x;
  z_ = z;
}

bool Builder::take(WorldUpdate& out) {
  std::lock_guard<std::mutex> g(lock_);
  if (done_.empty()) return false;
  out = std::move(done_.front());
  done_.pop_front();
  return true;
}

std::string Builder::error() const {
  std::lock_guard<std::mutex> g(lock_);
  return error_;
}

void Builder::run() {
#ifdef __SWITCH__
  // Horizon never moves a thread between cores, and doesn't share a core between threads of the same
  // priority: left on the game's core this thread would starve drawing until the world had loaded.
  // It gets a core of its own (2; the game is on 0, the system uses 3) and a lower priority anyway.
  svcSetThreadCoreMask(threadGetCurHandle(), 2, 1u << 2);
  svcSetThreadPriority(threadGetCurHandle(), 0x2D);
#endif
  try {
    // a runtime of its own (QuickJS runtimes are one thread each) running the same bundle
    Script script(logic_, [](float, float) { return 0.0f; });
    const auto t0 = std::chrono::steady_clock::now();
    script.startMirror(root_, x_, z_);
    for (;;) {
      script.pumpJobs();
      const std::string e = script.mirrorError();
      if (!e.empty()) throw std::runtime_error(e);
      if (script.mirrorReady()) break;
      if (stop_) return;
      std::this_thread::sleep_for(std::chrono::milliseconds(5));
    }
    std::printf("world: loaded in %.1f s (the web game's loader)\n",
                std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count());
    float floorX = std::numeric_limits<float>::infinity(), floorZ = floorX;
    while (!stop_) {
      const auto started = std::chrono::steady_clock::now();
      const float x = x_, z = z_;
      WorldUpdate u;
      u.changes = script.sync(x, z);
      script.pumpJobs();  // the tiles it asked for
      if (std::hypot(x - floorX, z - floorZ) > FLOOR_REFRESH) {
        floorX = x;
        floorZ = z;
        const float half = (FLOOR_N - 1) * FLOOR_STEP / 2;
        u.floor = {x - half, z - half, FLOOR_STEP, FLOOR_N, script.floorGrid(x - half, z - half, FLOOR_N, FLOOR_STEP)};
      }
      const bool something = !u.changes.add.empty() || !u.changes.remove.empty() || !u.changes.show.empty() || !u.changes.hide.empty() || u.floor.n;
      if (something) {
        std::lock_guard<std::mutex> g(lock_);
        done_.push_back(std::move(u));
      }
      ready_ = true;
      std::unique_lock<std::mutex> g(lock_);
      wake_.wait_until(g, started + SYNC_EVERY, [this] { return stop_.load(); });
    }
  } catch (const std::exception& e) {
    std::lock_guard<std::mutex> g(lock_);
    error_ = e.what();
  }
}
