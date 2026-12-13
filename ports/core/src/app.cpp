#include "app.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <sstream>
#include <stdexcept>

#include <glm/gtc/matrix_transform.hpp>
#include <glm/gtc/type_ptr.hpp>

namespace {

constexpr float DRAW_RANGE = 3200;     // metres: mirrored meshes drawn within this of you
constexpr int UPDATES_PER_FRAME = 4;   // batches of changes applied a frame (the rest wait their turn)
constexpr float BIG = 20000;           // metres across: the backdrop (pushed back in depth, never culled by range)

std::string readText(const std::string& path) {
  std::ifstream f(path, std::ios::binary);
  std::stringstream ss;
  ss << f.rdbuf();
  return ss.str();
}

}  // namespace

App::App(const AppConfig& cfg) : world_(cfg.worldDir) {
  script_ = std::make_unique<Script>(cfg.logicSource, [this](float x, float z) { return floorAt(x, z); });
  // the look comes from the web game's own code, through the bundle
  world_.seaLevel = float(script_->look("SEA_LEVEL"));
  Look look;
  look.sea = uint32_t(script_->look("SEA_COLOUR"));
  setLook(look);
  script_->createPlayer(cfg.startX, cfg.startZ, readText(cfg.worldDir + "places.json"), cfg.lang);
  script_->createSky();
  if (cfg.startMinutes >= 0) script_->setTime(cfg.startMinutes);
  // the world: the web game's loader, on a thread of its own (it reads world/... under worldDir's parent)
  std::string root = cfg.worldDir;
  if (root.size() >= 6 && root.compare(root.size() - 6, 6, "world/") == 0) root.resize(root.size() - 6);
  builder_ = std::make_unique<Builder>(cfg.logicSource, root, cfg.startX, cfg.startZ);

  renderer_ = std::make_unique<Renderer>();
  sea_.upload(seaMesh(45000, world_.seaLevel));
  figure_.upload(figureMesh(0x7c6a9a, 0x1f2430));
  text_ = std::make_unique<Text>(cfg.fontFile);
}

float App::floorAt(float x, float z) const {
  // the web game's own ground (detailed tiles, decks) round you, else the coarse heights until it comes
  const float h = floor_.at(x, z);
  return std::isnan(h) ? world_.floorHeight(x, z) : h;
}

void App::apply(WorldUpdate& u) {
  for (int id : u.changes.remove) {
    auto it = items_.find(id);
    if (it == items_.end()) continue;
    it->second.instanced.free();
    it->second.mesh.free();
    items_.erase(it);
  }
  for (MirrorMesh& m : u.changes.add) {
    Item& it = items_[m.id];
    it.model = glm::make_mat4(m.matrix);
    it.mesh.upload(fromArrays(m.arrays, m.hex, m.glow));
    if (!it.mesh.ready()) {
      items_.erase(m.id);
      continue;
    }
    if (!m.instances.empty()) {
      std::vector<float> tints = m.tints;
      if (tints.size() * 16 != m.instances.size() * 3) tints.assign(m.instances.size() / 16 * 3, 1.0f);
      it.instanced.upload(it.mesh, m.instances, tints);
      // the plants' box, moved into the world by the mesh's own matrix
      it.lo = glm::vec3(it.model * glm::vec4(it.instanced.lo, 1));
      it.hi = glm::vec3(it.model * glm::vec4(it.instanced.hi, 1));
    } else {
      // the mesh's box, moved into the world
      glm::vec3 lo(1e9f), hi(-1e9f);
      for (int k = 0; k < 8; k++) {
        const glm::vec3 c(k & 1 ? it.mesh.hi.x : it.mesh.lo.x, k & 2 ? it.mesh.hi.y : it.mesh.lo.y, k & 4 ? it.mesh.hi.z : it.mesh.lo.z);
        const glm::vec3 w = glm::vec3(it.model * glm::vec4(c, 1));
        lo = glm::min(lo, w);
        hi = glm::max(hi, w);
      }
      it.lo = lo;
      it.hi = hi;
    }
  }
  for (int id : u.changes.show)
    if (auto it = items_.find(id); it != items_.end()) it->second.shown = true;
  for (int id : u.changes.hide)
    if (auto it = items_.find(id); it != items_.end()) it->second.shown = false;
  if (u.floor.n) floor_ = std::move(u.floor);
}

void App::frame(const PadInput& pad, float dt, int width, int height) {
  const std::string was = view_.place;
  view_ = script_->step(pad, std::min(dt, 0.1f));
  if (view_.place != was) std::printf("%s\n", view_.place.c_str());
  sky_ = script_->tickSky(std::min(dt, 0.1f));

  // the world thread: where you are, and what it's built since
  builder_->viewer(view_.x, view_.z);
  if (const std::string e = builder_->error(); !e.empty()) throw std::runtime_error("world: " + e);
  WorldUpdate u;
  for (int n = 0; n < UPDATES_PER_FRAME && builder_->take(u); n++) apply(u);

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
  f.fogFar = std::clamp(1.73f / std::max(sky_.fog, 1e-6f), 1500.0f, 14000.0f);
  f.fogNear = f.fogFar * 0.12f;
  renderer_->begin(f, width, height);

  renderer_->draw(sea_, glm::translate(glm::mat4(1), glm::vec3(eye.x, 0, eye.z)));
  for (const auto& [id, it] : items_) {
    if (!it.shown) continue;
    const bool big = it.hi.x - it.lo.x > BIG;
    if (!renderer_->visible(it.lo, it.hi, big ? 1e9f : DRAW_RANGE)) continue;
    if (it.instanced.count) renderer_->draw(it.instanced, it.model);
    else renderer_->draw(it.mesh, it.model, big);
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
  if (!builder_->ready()) text_->write("Building the world…", width / 2.0f, height - 40 * s, 20 * s, glm::vec3(1), 0.5f);
  text_->end();
}
