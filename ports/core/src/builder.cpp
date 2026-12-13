#include "builder.h"

#include <chrono>

Builder::Builder(const World& world, std::string logicSource, std::string buildingsJson, std::vector<uint8_t> trees,
                 std::vector<uint8_t> bushes, float squareSize)
    : world_(world),
      logic_(std::move(logicSource)),
      buildings_(std::move(buildingsJson)),
      trees_(std::move(trees)),
      bushes_(std::move(bushes)),
      size_(squareSize),
      thread_(&Builder::run, this) {}

Builder::~Builder() {
  {
    std::lock_guard<std::mutex> g(lock_);
    stop_ = true;
  }
  wake_.notify_all();
  thread_.join();
}

void Builder::request(int cx, int cz) {
  {
    std::lock_guard<std::mutex> g(lock_);
    todo_.emplace_back(cx, cz);
  }
  wake_.notify_one();
}

bool Builder::take(BuiltSquare& out) {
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
  std::unique_ptr<Script> script;
  try {
    // a runtime of its own (QuickJS runtimes are one thread each), running the same bundle
    script = std::make_unique<Script>(logic_, [this](float x, float z) { return world_.floorHeight(x, z); });
    script->createWorld(buildings_, trees_, bushes_);
    buildings_.clear();
    trees_.clear();
    bushes_.clear();
  } catch (const std::exception& e) {
    std::lock_guard<std::mutex> g(lock_);
    error_ = e.what();
    return;
  }
  for (;;) {
    std::pair<int, int> next;
    {
      std::unique_lock<std::mutex> g(lock_);
      wake_.wait(g, [this] { return stop_ || !todo_.empty(); });
      if (stop_) return;
      next = todo_.front();
      todo_.pop_front();
    }
    const auto started = std::chrono::steady_clock::now();
    BuiltSquare b;
    b.cx = next.first;
    b.cz = next.second;
    const float x0 = b.cx * size_, z0 = b.cz * size_, x1 = x0 + size_, z1 = z0 + size_;
    try {
      b.roads = roadsIn(world_, x0, z0, x1, z1);
      const BuildingParts p = script->buildingsIn(x0, z0, x1, z1);
      b.walls = fromArrays(p.walls, look().wall);
      b.roofs = fromArrays(p.roofs, look().roof);
      b.glass = fromArrays(p.glass, 0x2b3946, 1);
      b.frames = fromArrays(p.frames, 0xeeece6);
      b.doors = fromArrays(p.doors, 0x6a3a28);
      b.trees = script->plantsIn("tree", x0, z0, x1, z1);
      b.bushes = script->plantsIn("bush", x0, z0, x1, z1);
    } catch (const std::exception& e) {
      std::lock_guard<std::mutex> g(lock_);
      error_ = e.what();
      return;
    }
    b.ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - started).count();
    std::lock_guard<std::mutex> g(lock_);
    done_.push_back(std::move(b));
  }
}
