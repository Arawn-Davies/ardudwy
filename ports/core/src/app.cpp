#include "app.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <sstream>

#include <glm/gtc/matrix_transform.hpp>

namespace {

constexpr float TERRAIN_RANGE = 2600;  // metres: tiles drawn within this of you
constexpr float TERRAIN_DROP = 3200;   // and freed past this
constexpr float CELL = 512;            // roads and buildings come in squares this size
constexpr float CELL_RANGE = 1300;
constexpr float CELL_DROP = 1800;
constexpr int TILES_PER_FRAME = 4;
constexpr int CELLS_PER_FRAME = 1;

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

  renderer_ = std::make_unique<Renderer>();
  backdrop_.upload(backdropMesh(world_, 2));
  sea_.upload(seaMesh(45000, world_.seaLevel));
  water_.upload(waterMesh(world_));
  figure_.upload(figureMesh(0x7c6a9a, 0x1f2430));
  tiles_.resize(world_.tiles.size());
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
  // roads and buildings, square by square
  const int ccx = int(std::floor(x / CELL)), ccz = int(std::floor(z / CELL));
  const int reach = int(std::ceil(CELL_RANGE / CELL));
  int built = 0;
  for (int dz = -reach; dz <= reach && built < CELLS_PER_FRAME; dz++)
    for (int dx = -reach; dx <= reach && built < CELLS_PER_FRAME; dx++) {
      const int cx = ccx + dx, cz = ccz + dz;
      const float d = std::hypot((cx + 0.5f) * CELL - x, (cz + 0.5f) * CELL - z);
      if (d > CELL_RANGE || cells_.count(cellKey(cx, cz))) continue;
      Cell& c = cells_[cellKey(cx, cz)];
      const float x0 = cx * CELL, z0 = cz * CELL;
      c.roads.upload(roadsIn(world_, x0, z0, x0 + CELL, z0 + CELL));
      c.buildings.upload(buildingsIn(world_, x0, z0, x0 + CELL, z0 + CELL));
      built++;
    }
  for (auto it = cells_.begin(); it != cells_.end();) {
    const int cx = int(it->first >> 32), cz = int(int32_t(uint32_t(it->first)));
    if (std::hypot((cx + 0.5f) * CELL - x, (cz + 0.5f) * CELL - z) > CELL_DROP) {
      it->second.roads.free();
      it->second.buildings.free();
      it = cells_.erase(it);
    } else ++it;
  }
}

void App::frame(const PadInput& pad, float dt, int width, int height) {
  const std::string was = view_.place;
  view_ = script_->step(pad, std::min(dt, 0.1f));
  if (view_.place != was) std::printf("%s\n", view_.place.c_str());
  stream();

  Frame f;
  const glm::vec3 eye(view_.camX, view_.camY, view_.camZ);
  const glm::mat4 proj = glm::perspective(glm::radians(60.0f), float(width) / float(std::max(height, 1)), 0.5f, 30000.0f);
  f.viewProj = proj * glm::lookAt(eye, glm::vec3(view_.lookX, view_.lookY, view_.lookZ), glm::vec3(0, 1, 0));
  f.eye = eye;
  f.sunDir = glm::normalize(glm::vec3(-0.45f, 0.75f, 0.4f));
  f.sky = rgb(0xa9c4dc);
  f.fogNear = 1500;
  f.fogFar = 12000;
  renderer_->begin(f, width, height);

  renderer_->draw(backdrop_, glm::mat4(1), true);
  renderer_->draw(sea_, glm::translate(glm::mat4(1), glm::vec3(eye.x, 0, eye.z)));
  for (const Mesh& t : tiles_)
    if (t.ready() && renderer_->visible(t.lo, t.hi, TERRAIN_RANGE + 200)) renderer_->draw(t);
  renderer_->draw(water_);
  for (const auto& [k, c] : cells_) {
    if (c.roads.ready() && renderer_->visible(c.roads.lo, c.roads.hi, CELL_RANGE + CELL)) renderer_->draw(c.roads);
    if (c.buildings.ready() && renderer_->visible(c.buildings.lo, c.buildings.hi, CELL_RANGE + CELL)) renderer_->draw(c.buildings);
  }
  glm::mat4 me = glm::translate(glm::mat4(1), glm::vec3(view_.x, view_.y, view_.z));
  me = glm::rotate(me, view_.yaw, glm::vec3(0, 1, 0));
  renderer_->draw(figure_, me);
}
