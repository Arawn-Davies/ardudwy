#include "app.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <sstream>
#include <stdexcept>

#include <glm/gtc/matrix_transform.hpp>

namespace {

// as the web game streams its chunks (src/world/chunks.ts): freed past range x 1.3 + 150 m
constexpr float FREE_FACTOR = 1.3f;
constexpr float FREE_MARGIN = 150;
constexpr int UPLOADS_PER_FRAME = 2;  // units uploaded a frame (the rest wait their turn)
constexpr float BIG = 20000;          // metres across: the backdrop, pushed back in depth

std::string readText(const std::string& path) {
  std::ifstream f(path, std::ios::binary);
  std::stringstream ss;
  ss << f.rdbuf();
  return ss.str();
}

}  // namespace

App::App(const AppConfig& cfg) {
  pack_ = std::make_unique<Pack>(cfg.worldDir);
  script_ = std::make_unique<Script>(cfg.logicSource, [this](float x, float z) { return floorAt(x, z); });
  // the look comes from the web game's own code, through the bundle
  seaLevel_ = float(script_->look("SEA_LEVEL"));
  Look look;
  look.sea = uint32_t(script_->look("SEA_COLOUR"));
  setLook(look);
  script_->createPlayer(cfg.startX, cfg.startZ, readText(cfg.worldDir + "places.json"), cfg.lang);
  script_->createSky();
  if (cfg.startMinutes >= 0) script_->setTime(cfg.startMinutes);

  renderer_ = std::make_unique<Renderer>();
  sea_.upload(seaMesh(45000, seaLevel_));
  figure_.upload(figureMesh(0x7c6a9a, 0x1f2430));
  text_ = std::make_unique<Text>(cfg.fontFile);

  // what's always there (the coarse ground everywhere, the backdrop, water) and the chunks round the
  // start, read before play so you never stand in an empty world
  const auto t0 = std::chrono::steady_clock::now();
  units_.resize(pack_->units().size());
  for (size_t k = 0; k < units_.size(); k++) {
    const PackUnit& u = pack_->units()[k];
    const bool start = u.kind == PackUnit::Chunk && std::hypot(u.x - cfg.startX, u.z - cfg.startZ) <= u.range;
    if (u.kind == PackUnit::Chunk && !start) continue;
    LoadedUnit l = pack_->loadNow(int(k));
    upload(l);
  }
  std::printf("world: read in %.1f s\n", std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count());
}

float App::floorAt(float x, float z) const {
  const float h = pack_->floorAt(x, z);
  return std::isnan(h) ? seaLevel_ : h;
}

void App::upload(LoadedUnit& l) {
  Unit& u = units_[size_t(l.unit)];
  const PackUnit& pu = pack_->units()[size_t(l.unit)];
  u.drawn.resize(pu.meshes.size());
  for (size_t k = 0; k < pu.meshes.size(); k++) {
    u.drawn[k].mesh.upload(l.geometry[k]);
    if (!l.instances[k].empty()) u.drawn[k].instanced.upload(u.drawn[k].mesh, l.instances[k], l.tints[k]);
  }
  u.state = Unit::In;
}

void App::stream(float x, float z) {
  // what the loader has read since
  LoadedUnit l;
  for (int n = 0; n < UPLOADS_PER_FRAME && pack_->take(l); n++) upload(l);
  if (const std::string e = pack_->error(); !e.empty()) throw std::runtime_error("world: " + e);
  // the chunks: shown in range, read when they come in range, freed well past it
  const auto& units = pack_->units();
  for (size_t k = 0; k < units.size(); k++) {
    const PackUnit& pu = units[k];
    Unit& u = units_[k];
    if (pu.kind != PackUnit::Chunk) {
      u.shown = true;
      continue;
    }
    const float d = std::hypot(pu.x - x, pu.z - z);
    if (d <= pu.range) {
      if (u.state == Unit::Out) {
        u.state = Unit::Loading;
        pack_->request(int(k));
      }
      u.shown = u.state == Unit::In;
    } else {
      u.shown = false;
      if (u.state == Unit::In && d > pu.range * FREE_FACTOR + FREE_MARGIN) {
        for (Drawn& dr : u.drawn) {
          dr.instanced.free();
          dr.mesh.free();
        }
        u.drawn.clear();
        u.state = Unit::Out;
      }
    }
  }
  // a tile's coarse ground shows wherever its detailed ground doesn't
  for (size_t k = 0; k < units.size(); k++)
    if (units[k].standIn >= 0 && units_[k].shown) units_[size_t(units[k].standIn)].shown = false;
}

void App::frame(const PadInput& pad, float dt, int width, int height) {
  const std::string was = view_.place;
  view_ = script_->step(pad, std::min(dt, 0.1f));
  if (view_.place != was) std::printf("%s\n", view_.place.c_str());
  sky_ = script_->tickSky(std::min(dt, 0.1f));
  stream(view_.x, view_.z);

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
  const auto& units = pack_->units();
  for (size_t k = 0; k < units.size(); k++) {
    const Unit& u = units_[k];
    if (!u.shown || u.state != Unit::In) continue;
    const PackUnit& pu = units[k];
    for (size_t m = 0; m < u.drawn.size(); m++) {
      const PackMesh& pm = pu.meshes[m];
      const Drawn& dr = u.drawn[m];
      if (pm.hidden || !dr.mesh.ready()) continue;
      // the web game's rules for when it's drawn: a terrain level by distance, window trims when near
      if (pm.lod) {
        const float d = glm::distance(eye, pm.lodCentre);
        if (d < pm.lodFrom || d >= pm.lodTo) continue;
      }
      if (pm.near && std::hypot(pm.nearX - view_.x, pm.nearZ - view_.z) >= pm.nearRange) continue;
      const bool big = pm.hi.x - pm.lo.x > BIG;
      if (!renderer_->visible(pm.lo, pm.hi, big ? 1e9f : 1e9f)) continue;
      if (dr.instanced.count) renderer_->draw(dr.instanced, pm.matrix);
      else renderer_->draw(dr.mesh, pm.matrix, big);
    }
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
