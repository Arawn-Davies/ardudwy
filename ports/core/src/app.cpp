#include "app.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <iterator>
#include <sstream>

#include <glm/gtc/matrix_transform.hpp>

namespace {

constexpr float TERRAIN_RANGE = 2600;  // metres: tiles drawn within this of you
constexpr float TERRAIN_DROP = 3200;   // and freed past this
constexpr float CELL = 512;            // roads and buildings come in squares this size
constexpr float CELL_RANGE = 1300;
constexpr float CELL_DROP = 1800;
constexpr int TILES_PER_FRAME = 4;
constexpr int UPLOADS_PER_FRAME = 2;

std::vector<uint8_t> readBytes(const std::string& path) {
  std::ifstream f(path, std::ios::binary);
  return std::vector<uint8_t>((std::istreambuf_iterator<char>(f)), std::istreambuf_iterator<char>());
}

std::string readText(const std::string& path) {
  std::ifstream f(path, std::ios::binary);
  std::stringstream ss;
  ss << f.rdbuf();
  return ss.str();
}

int64_t cellKey(int cx, int cz) { return (int64_t(cx) << 32) ^ uint32_t(cz); }

}  // namespace

App::App(const AppConfig& cfg) : world_(cfg.worldDir) {
  script_ = std::make_unique<Script>(cfg.logicSource, [this](float x, float z) { return world_.floorHeight(x, z); });
  // the look comes from the web game's own code, through the bundle
  world_.seaLevel = float(script_->look("SEA_LEVEL"));
  Look look;
  look.cover = script_->coverColours();
  look.wall = uint32_t(script_->look("WALL_COLOUR"));
  look.roof = uint32_t(script_->look("ROOF_COLOUR"));
  look.road = uint32_t(script_->look("ROAD_COLOUR"));
  look.path = uint32_t(script_->look("PATH_COLOUR"));
  look.water = uint32_t(script_->look("WATER_COLOUR"));
  look.sea = uint32_t(script_->look("SEA_COLOUR"));
  setLook(look);
  script_->createPlayer(cfg.startX, cfg.startZ, readText(cfg.worldDir + "places.json"), cfg.lang);
  script_->createSky();
  // buildings and plants come from the web game's own builders (src/shared/port.ts), on a thread of their own
  builder_ = std::make_unique<Builder>(world_, cfg.logicSource, readText(cfg.worldDir + "buildings.json"),
                                       readBytes(cfg.worldDir + "vegetation/trees.bin"), readBytes(cfg.worldDir + "vegetation/bushes.bin"), CELL);
  if (cfg.startMinutes >= 0) script_->setTime(cfg.startMinutes);  // the sky starts mid-morning unless asked otherwise

  renderer_ = std::make_unique<Renderer>();
  backdrop_.upload(backdropMesh(world_, 2));
  sea_.upload(seaMesh(45000, world_.seaLevel));
  water_.upload(waterMesh(world_));
  figure_.upload(figureMesh(0x7c6a9a, 0x1f2430));
  treeShape_.upload(fromArrays(script_->plantShape("tree", cfg.highDetail), 0xffffff));
  bushShape_.upload(fromArrays(script_->plantShape("bush", false), 0xffffff));
  tiles_.resize(world_.tiles.size());
  text_ = std::make_unique<Text>(cfg.fontFile);
}

void App::Cell::free() {
  for (Mesh* m : {&roads, &walls, &roofs, &glass, &frames, &doors}) m->free();
  trees.free();
  bushes.free();
}

void App::stream() {
  const float x = view_.x, z = view_.z;
  // terrain: the nearest missing tiles first, a few a frame; far ones freed
  std::vector<std::pair<float, int>> want;
  for (size_t k = 0; k < world_.tiles.size(); k++) {
    const Tile& t = world_.tiles[k];
    const float cx = (t.tx + 0.5f) * world_.tileSize, cz = (t.tz + 0.5f) * world_.tileSize;
    const float d = std::hypot(cx - x, cz - z);
    if (d > TERRAIN_DROP && tiles_[k].ready()) tiles_[k].free();
    else if (d <= TERRAIN_RANGE && !tiles_[k].ready()) want.push_back({d, int(k)});
  }
  std::sort(want.begin(), want.end());
  for (size_t n = 0; n < want.size() && n < size_t(TILES_PER_FRAME); n++) {
    const int k = want[n].second;
    tiles_[k].upload(terrainTile(world_, k, want[n].first < 700 ? 1 : 2));
  }
  // roads, buildings and plants, square by square: asked of the builder, nearest first, and uploaded as they come
  const int ccx = int(std::floor(x / CELL)), ccz = int(std::floor(z / CELL));
  const int reach = int(std::ceil(CELL_RANGE / CELL));
  std::vector<std::pair<float, std::pair<int, int>>> missing;
  for (int dz = -reach; dz <= reach; dz++)
    for (int dx = -reach; dx <= reach; dx++) {
      const int cx = ccx + dx, cz = ccz + dz;
      const float d = std::hypot((cx + 0.5f) * CELL - x, (cz + 0.5f) * CELL - z);
      if (d <= CELL_RANGE && !cells_.count(cellKey(cx, cz))) missing.push_back({d, {cx, cz}});
    }
  std::sort(missing.begin(), missing.end());
  for (const auto& m : missing) {
    cells_[cellKey(m.second.first, m.second.second)];  // asked for: not ready yet
    builder_->request(m.second.first, m.second.second);
  }
  BuiltSquare b;
  for (int n = 0; n < UPLOADS_PER_FRAME && builder_->take(b); n++) {
    auto it = cells_.find(cellKey(b.cx, b.cz));
    if (it == cells_.end()) continue;  // left behind before it was done
    Cell& c = it->second;
    c.roads.upload(b.roads);
    c.walls.upload(b.walls);
    c.roofs.upload(b.roofs);
    c.glass.upload(b.glass);
    c.frames.upload(b.frames);
    c.doors.upload(b.doors);
    c.trees.upload(treeShape_, b.trees.matrices, b.trees.colours);
    c.bushes.upload(bushShape_, b.bushes.matrices, b.bushes.colours);
    c.ready = true;
    if (b.ms > 40) std::printf("square %d,%d built in %.0f ms (off the game thread)\n", b.cx, b.cz, b.ms);
  }
  if (const std::string e = builder_->error(); !e.empty()) throw std::runtime_error("builder: " + e);
  for (auto it = cells_.begin(); it != cells_.end();) {
    const int cx = int(it->first >> 32), cz = int(int32_t(uint32_t(it->first)));
    if (std::hypot((cx + 0.5f) * CELL - x, (cz + 0.5f) * CELL - z) > CELL_DROP) {
      it->second.free();
      it = cells_.erase(it);
    } else ++it;
  }
}

void App::frame(const PadInput& pad, float dt, int width, int height) {
  const std::string was = view_.place;
  view_ = script_->step(pad, std::min(dt, 0.1f));
  if (view_.place != was) std::printf("%s\n", view_.place.c_str());
  stream();
  sky_ = script_->tickSky(std::min(dt, 0.1f));

  Frame f;
  const glm::vec3 eye(view_.camX, view_.camY, view_.camZ);
  const glm::mat4 proj = glm::perspective(glm::radians(60.0f), float(width) / float(std::max(height, 1)), 0.5f, 30000.0f);
  f.viewProj = proj * glm::lookAt(eye, glm::vec3(view_.lookX, view_.lookY, view_.lookZ), glm::vec3(0, 1, 0));
  f.eye = eye;
  // the light, from the web game's sky: the sun where the clock puts it, the weather's haze
  f.sunDir = glm::normalize(glm::vec3(sky_.sunX, std::max(sky_.sunY, 0.05f), sky_.sunZ));
  f.sun = sky_.sunStrength;
  f.ambient = sky_.ambient;
  f.night = sky_.night;
  const glm::vec3 day = glm::mix(rgb(0xa9c4dc), rgb(0x9aa3ab), std::min(1.0f, sky_.rain + sky_.fog * 1500));
  f.sky = glm::mix(day, rgb(0x0b1424), sky_.night);
  // the haze: as the web game's exponential fog, nearly opaque at 1.73 / density
  f.fogFar = std::clamp(1.73f / std::max(sky_.fog, 1e-6f), 1500.0f, 14000.0f);
  f.fogNear = f.fogFar * 0.12f;
  renderer_->begin(f, width, height);

  renderer_->draw(backdrop_, glm::mat4(1), true);
  renderer_->draw(sea_, glm::translate(glm::mat4(1), glm::vec3(eye.x, 0, eye.z)));
  for (const Mesh& t : tiles_)
    if (t.ready() && renderer_->visible(t.lo, t.hi, TERRAIN_RANGE + 200)) renderer_->draw(t);
  renderer_->draw(water_);
  for (const auto& [k, c] : cells_) {
    for (const Mesh* m : {&c.roads, &c.walls, &c.roofs, &c.frames, &c.doors, &c.glass})
      if (m->ready() && renderer_->visible(m->lo, m->hi, CELL_RANGE + CELL)) renderer_->draw(*m);
  }
  for (const auto& [k, c] : cells_) {
    if (c.trees.count && renderer_->visible(c.trees.lo, c.trees.hi, CELL_RANGE + CELL)) renderer_->draw(c.trees);
    if (c.bushes.count && renderer_->visible(c.bushes.lo, c.bushes.hi, CELL_RANGE)) renderer_->draw(c.bushes);
  }
  glm::mat4 me = glm::translate(glm::mat4(1), glm::vec3(view_.x, view_.y, view_.z));
  me = glm::rotate(me, view_.yaw, glm::vec3(0, 1, 0));
  renderer_->draw(figure_, me);
  hud(width, height);
}

void App::hud(int width, int height) {
  // where you are, the date, the time and the weather: top right, as the web game's clock panel
  const float s = height / 720.0f;
  text_->begin(width, height);
  const float x = width - 24 * s;
  float y = 40 * s;
  const std::string lines[] = {view_.place, sky_.date, sky_.time + " · " + sky_.weather, sky_.moon};
  for (const auto& line : lines) {
    if (line.empty()) continue;
    text_->write(line, x, y, 22 * s, glm::vec3(1), 1);
    y += 28 * s;
  }
  text_->end();
}
