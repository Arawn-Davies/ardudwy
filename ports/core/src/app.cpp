#include "app.h"
#include "gl.h"
#include "files.h"
#include "json.hpp"
#include "mixer.h"

#include <algorithm>
#include <iterator>
#include <cctype>
#include <cstdlib>
#include <exception>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <sstream>
#include <stdexcept>

#include <glm/gtc/matrix_transform.hpp>

namespace {

// as the web game streams its chunks (src/world/chunks.ts): freed past range x 1.3 + 150 m
// a unit read in is let go this far past its range (times it, and more): the Switch keeps less (its memory)
#ifdef __SWITCH__
constexpr float FREE_FACTOR = 1.15f;
#else
constexpr float FREE_FACTOR = 1.3f;
#endif
constexpr float FREE_MARGIN = 150;
constexpr float STREAM_MARGIN = 256;
// metres round you whose sectors of the map are held (as the web game's: what's drawn, 3.5 km, and a margin; the
// Switch's nearer, for its memory: its world's buildings, solids and roads to 3 km)
#ifdef __SWITCH__
constexpr float SECTOR_RADIUS = 3000;
#else
constexpr float SECTOR_RADIUS = 4000;
#endif
constexpr int UPLOADS_PER_FRAME = 2;  // maximum during ordinary traversal
constexpr double UPLOAD_MS = 2;       // that time, a frame; and while what's round you is missing (a jump)
constexpr double UPLOAD_NEAR_MS = 8;
constexpr float NEAR_YOU = 600;       // metres: what's round you, timed as it's read in after a jump
constexpr float BIG = 20000;          // metres across: the backdrop, pushed back in depth

std::string readText(const std::string& path) {
  std::ifstream f(filePath(path), std::ios::binary);
  std::stringstream ss;
  ss << f.rdbuf();
  return ss.str();
}

// the fog as the shader has it (world/fog.ts's fogAmount), for leaving out what it hides entirely
float fogAmount(const Frame& f, float d, float eyeY, float atY) {
  const float a = std::max(eyeY - f.seaLevel, 0.0f) / f.fogHeight, b = std::max(atY - f.seaLevel, 0.0f) / f.fogHeight;
  const float mean = std::fabs(b - a) < 1e-3f ? std::exp(-a) : (std::exp(-a) - std::exp(-b)) / (b - a);
  return 1 - std::exp(-f.fogBeta * d * mean);
}

}  // namespace

App::App(const AppConfig& cfg) {
  // the splash's bar and its line, as the start gets on (the lines are the web game's, from the bundle)
  const auto began = std::chrono::steady_clock::now();
  const int lineStart = int(std::chrono::duration_cast<std::chrono::milliseconds>(began.time_since_epoch()).count() % 1000);
  auto stage = [&](float f) {
    if (!cfg.progress || !script_) return;
    const float secs = std::chrono::duration<float>(std::chrono::steady_clock::now() - began).count();
    cfg.progress(f, script_->loadingLine(secs, lineStart, cfg.lang));
  };
  script_ = std::make_unique<Script>(cfg.logicSource, [this](float x, float z) { return floorAt(x, z); }, cfg.saveDir, cfg.region);
  // your settings, God Mode and language, as you left them
  const std::string storedLang = script_->loadSettings();
  const std::string lang = cfg.langGiven ? cfg.lang : storedLang;
  stage(0.02f);
  worlds_ = {{cfg.worldDir}};
  // (joined.json: the worlds beside this one, each its folder from here and how far it's moved)
  nlohmann::json counties = nlohmann::json::array();
  if (const auto joins = nlohmann::json::parse(readText(cfg.worldDir + "joined.json"), nullptr, false); joins.is_array())
    for (const auto& j : joins) {
      const std::string dir = cfg.worldDir + j.at("dir").get<std::string>();
      if (std::FILE* there = openFile(dir + "pack.json", "rb")) {
        std::fclose(there);
        worlds_.push_back({dir, j.at("x").get<float>(), j.at("z").get<float>(), j.value("backdrop", true)});
        if (j.contains("region")) counties.push_back({{"region", j["region"]}, {"x", j["x"]}, {"z", j["z"]}});
      } else
        std::printf("joined: %s isn't here\n", dir.c_str());
    }
  script_->setJoins(counties.dump());
  pack_ = std::make_unique<Pack>(worlds_, [&](float part) { stage(0.02f + part * 0.20f); });
  stage(0.22f);
  // the look comes from the web game's own code, through the bundle
  seaLevel_ = float(script_->look("SEA_LEVEL"));
  Look look;
  look.sea = uint32_t(script_->look("SEA_COLOUR"));
  setLook(look);
  // where a new game starts: as asked (--at), else the region's
  float regionX = cfg.startX, regionZ = cfg.startZ;
  if (std::isnan(regionX) || std::isnan(regionZ)) script_->regionStart(regionX, regionZ);
  // a world in sectors: those round the start held (their floor, solids, decks, roads and buildings); else the
  // whole map's, read now
  worldDir_ = cfg.worldDir;
  const auto profile = nlohmann::json::parse(script_->text("RAIL_PROFILE"), nullptr, false);
  if (profile.is_array()) for (const auto& p : profile)
    railProfile_.emplace_back(p.at(0).get<float>(),p.at(2).get<float>(),p.at(1).get<float>());
  sectored_ = pack_->sectored();
  if (sectored_) {
    // (named as src/world/joined.ts names them: a square an earlier world has too, with this world's number after)
    for (size_t k = 0; k < worlds_.size(); k++) {
      const auto own = nlohmann::json::parse(readText(worlds_[k].dir + "sectors.json"));
      const float size = own.at("size").get<float>();
      for (const auto& c : own.at("list")) {
        const int a = c[0].get<int>(), b = c[1].get<int>();
        std::string key = std::to_string(a + int(std::lround(worlds_[k].x / size))) + "_" + std::to_string(b + int(std::lround(worlds_[k].z / size)));
        if (sectorFrom_.count(key)) key += "_" + std::to_string(k);
        sectorFrom_[key] = {int(k), std::to_string(a) + "_" + std::to_string(b)};
      }
    }
    std::printf("sectors: %d in the world\n", script_->setSectors(joinedText("sectors"), SECTOR_RADIUS));
    holdSectors(regionX, regionZ, true);
    stage(0.48f);
  } else {
    // every deck stood on, exactly (an older bake has none: the floor grid alone, as before)
    const std::string decks = readText(cfg.worldDir + "decks.json");
    if (!decks.empty()) script_->setDecks(decks);
  }
  const std::string places = joinedText("places");
  script_->createPlayer(regionX, regionZ, places, lang);
  // the places, for naming on the large map
  {
    const nlohmann::json pj = nlohmann::json::parse(places, nullptr, false);
    if (pj.is_object() && pj.contains("streets") && pj["streets"].is_array())
      for (const auto& p : pj["streets"])
        if (p.is_object() && p.contains("name") && p.contains("x") && p.contains("z"))
          streets_.push_back({p.value("name", std::string()), "street", p.value("x", 0.0f), p.value("z", 0.0f)});
    if (pj.is_object() && pj.contains("places") && pj["places"].is_array())
      for (const auto& p : pj["places"])
        if (p.is_object() && p.contains("name") && p.contains("x") && p.contains("z"))
          places_.push_back({p.value("name", std::string()), p.value("kind", std::string()), p.value("x", 0.0f), p.value("z", 0.0f)});
  }
  if (!std::isnan(cfg.startYaw)) script_->face(cfg.startYaw);
  script_->createSky();
  script_->createMenu(
      "Contains OS data © Crown copyright and database right; LiDAR from Natural Resources Wales (Open Government Licence); "
      "map data © OpenStreetMap contributors (ODbL).\nContains Ordnance Survey data © Crown copyright and database right 2026.", cfg.installedWorlds);
  menu_ = script_->menuView();
  // the people: the web game's walkers, near you
  stage(0.55f);
  // everything solid, so you (and everyone) walk round walls and buildings, not through them
  if (!sectored_) {
    const auto t1 = std::chrono::steady_clock::now();
    const std::string bytes = readText(cfg.worldDir + "solids.bin");
    // finer buckets than the web game's 256 m: each collision test then looks at far fewer footprints
    const int n = script_->setSolids(std::vector<uint8_t>(bytes.begin(), bytes.end()), 32);
    std::printf("solids: %d in %.1f s\n", n, std::chrono::duration<double>(std::chrono::steady_clock::now() - t1).count());
  }
  stage(0.7f);
  // Llanbedr airfield, for its aircraft (read before the town, which makes them)
  if (const std::string af = joinedText("airfield"); !af.empty()) std::printf("airfield: %d runways\n", script_->setAirfield(af));
  // the lakes and the reservoir (where cars stop; the reservoir's private land), read before the town
  if (const std::string wj = joinedText("water"); !wj.empty()) std::printf("water: %d bodies\n", script_->setWater(wj));
  // the people and the traffic: the web game's own, near you
  // the buildings first: the town puts packets inside them (and names the pubs)
  if (!sectored_)
    if (const std::string bj = readText(cfg.worldDir + "buildings.json"); !bj.empty()) std::printf("buildings: %d\n", script_->setBuildings(bj));
  // (in sectors, the town's roads are the held sectors' already: "null")
  script_->createTown(sectored_ ? std::string("null") : readText(cfg.worldDir + "roads-public.json"));
  for (const Script::Shape& sh : script_->townShapes()) {
    townShapes_.emplace_back();
    townShapes_.back().upload(fromArrays(sh.arrays, sh.hex, sh.glow));
    townShapes_.back().twoSided = sh.twoSided;
    townShapes_.back().surface = {sh.roughness, sh.metalness, sh.detailKind};
  }
  town_.resize(townShapes_.size());
  stage(0.85f);
  // the buildings: their doors, and the rooms behind them
  // the trains, on the railway the bake cut to the built world
  if (const std::string rail = readText(cfg.worldDir + "railway-built.json"); !rail.empty()) std::printf("railway: %d stations\n", script_->createTrains(rail));
  // carry on where you left off (and read the world round there, not round the start)
  float startX = regionX, startZ = regionZ;
  if (script_->loadGame(startX, startZ)) std::printf("save: carrying on at %.0f, %.0f\n", startX, startZ);
  // arriving from another region: how (travel.json, written by the one you left), taken up once
  saveDir_ = cfg.saveDir;
  {
    const std::string path = cfg.saveDir + "travel.json";
    const std::string text = readText(path);
    if (!text.empty()) {
      removeFile(path);
      if (script_->arrive(text)) {
        std::printf("travel: arrived from another region\n");
        fade_ = 1;  // (in from black: you were faded out leaving the other)
        if (cfg.flight.scene > 0) crossing_ = cfg.flight, crossing_.black = 0;  // (or down out of the clouds, flown in one go)
      }
    }
  }
  if (sectored_) holdSectors(startX, startZ, true);  // (where the game carries on: its sectors before the first frame)
#ifndef __SWITCH__
  // (left to itself, the script's heap was gone through whole each time it grew by half, as squares of the map came in:
  // 180 ms, and nothing found to clear. What's let go of is freed as it goes; this is only for what goes round in circles)
  script_->cleanUpAt(size_t(2) << 30);
#endif
  if (cfg.startMinutes >= 0) script_->setTime(cfg.startMinutes);

  renderer_ = std::make_unique<Renderer>(script_->text("FOG_GLSL"), script_->text("WATER_GLSL") + "\n" + script_->text("CLOSE_DETAIL_GLSL") + "\n" + script_->text("GRASS_LIGHT_GLSL") + "\n" + script_->text("SURFACE_GLSL"));
#ifdef ARDUDWY_LOOKS
  // what the surfaces are made of (the web game's photos and details), where this build draws them
  looks_ = std::make_unique<Looks>(cfg.worldDir);
  skinsDir_ = worlds_[0].dir;  // (the first of the joined worlds baked with them: one from before draws plain)
  for (const auto& w : worlds_)
    if (std::FILE* there = openFile(w.dir + "textures/skins/plastered_wall/color.jpg", "rb")) {
      std::fclose(there);
      skinsDir_ = w.dir;
      break;
    }
  skins_ = std::make_unique<Skins>(skinsDir_, script_->text("SKIN_TABLE"), 512);
  looks_->setSkins(skins_.get());
  renderer_->setLooks(looks_.get());
#endif
  applyVideo();  // Restore streaming distance before choosing the initial units.
  stage(0.89f);
  sea_.upload(seaMesh(45000, seaLevel_));
  text_ = std::make_unique<Text>(cfg.fontFile);
  script_->wooded = [this](float x, float z, bool bare) { return map_ && map_->wooded(x,z,bare); };
  map_ = std::make_unique<MapView>(worlds_, [this](float x, float z) { return pack_->worldAt(x, z); });

  // what's always there (the coarse ground everywhere, the backdrop, water) and the chunks round the
  // start, read before play so you never stand in an empty world
  const auto t0 = std::chrono::steady_clock::now();
  units_.resize(pack_->units().size());
  for (size_t k = 0; k < units_.size(); k++) {
    const PackUnit& pu = pack_->units()[k];
    if (byDistance(pu)) {
      distances_.push_back({pu.x, pu.z, pu.range, int(k)});
    } else {
      units_[k].shown = true;  // (what's always there, and an older pack's stand-ins, until a chunk over one is shown)
      fixedUnits_.push_back(int(k));
    }
  }
  std::vector<int> initial;
  for (size_t k = 0; k < units_.size(); k++) {
    const PackUnit& u = pack_->units()[k];
    const bool start = byDistance(u) && std::hypot(u.x - startX, u.z - startZ) <= u.range * renderDistance_;
    if (byDistance(u) && !start) continue;
    // Keep the full landscape and nearby streets. Let the nearest-first
    // worker bring in distant chunks once their fallback is on screen.
    if (start && u.kind == PackUnit::Chunk && u.standIn >= 0 &&
        std::hypot(u.x - startX, u.z - startZ) > 850) continue;
    if (start) activeUnits_.push_back(int(k));
    initial.push_back(int(k));
  }
  auto lastProgress = t0;
  for (size_t k = 0; k < initial.size(); k++) {
    LoadedUnit l = pack_->loadNow(initial[k]);
    upload(l);
    if (std::chrono::steady_clock::now() - lastProgress > std::chrono::milliseconds(100)) {
      stage(0.90f + 0.09f * float(k) / float(initial.size()));
      lastProgress = std::chrono::steady_clock::now();
    }
  }
  askText_ = cfg.askText;
  playVoices_ = cfg.playVoices;
  pendingCommands_ = cfg.commands;
  stage(1.f);
  std::printf("world: read in %.1f s\n", std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count());
}

App::~App() {
  // what's on the GPU, let go (the Switch goes to another region, or another game, in the same program)
  for (Unit& u : units_)
    for (Drawn& d : u.drawn) {
      d.instanced.free();
      d.mesh.free();
      d.farInstanced.free();
      d.farMesh.free();
    }
  for (auto& [id, m] : movers_) m.free();
  for (auto& [id, m] : moverShapes_) m.free();
  for (Instanced& m : town_) m.free();
  for (Mesh& m : townShapes_) m.free();
  sea_.free();
  // leaving: saved, as the web game is on leaving the page; but not while an error is unwinding (the game's
  // state may be half-way through a step: the last good save, two seconds old at most, stands), and a
  // destructor must never throw
  if (!script_ || std::uncaught_exceptions() > 0) return;
  try {
    script_->saveGame();
  } catch (...) {
  }
}

bool App::byDistance(const PackUnit& u) {
  // (the chunks, and a newer pack's stand-ins: each tile's 8 m and 16 m ground, which have a range)
  return u.kind == PackUnit::Chunk || (u.kind == PackUnit::StandIn && u.range > 0);
}

void App::applyVideo() {
  bool want = false;
  int textures = 1;
  float distance = 1.f;
  script_->nativeVideo(want, textures, distance);
  if (distance != renderDistance_) {
    renderDistance_ = distance;
    haveCandidates_ = false;  // Rebuild the search area even when standing still.
  }
#ifdef ARDUDWY_LOOKS
  if (want == eryriOn_ && (!want || textures == eryriTextures_)) return;
  std::string why;
  auto classic = [&](const std::string& reason) {
    renderer_->useEryri(false, why);
    renderer_->setLooks(looks_.get());
    eryriSkins_.reset();
    eryriLooks_.reset();  // (its scans' graphics memory given back)
    eryriOn_ = false;
    if (!reason.empty()) {
      std::printf("ERYRI couldn't start: %s\n", reason.c_str());
      script_->nativeEryriFailed(reason);
    }
  };
  if (!want) return classic("");
  if (!eryriLooks_ || textures != eryriTextures_) {
    const auto t0 = std::chrono::steady_clock::now();
    eryriLooks_.reset();  // (the other size's freed before this one's read)
    auto scans = std::make_unique<Looks>(worldDir_, textures);
    if (!scans->failed().empty()) return classic(scans->failed());
    eryriSkins_ = textures < 2 ? std::make_unique<Skins>(skinsDir_, script_->text("SKIN_TABLE"), 1024) : nullptr;  // (else Classic's 512)
    scans->setSkins(eryriSkins_ && eryriSkins_->colour ? eryriSkins_.get() : skins_.get());
    eryriLooks_ = std::move(scans);
    eryriTextures_ = textures;
    std::printf("eryri: the scans (1/%d) read in %.1f s\n", textures, std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count());
  }
  if (!renderer_->useEryri(true, why)) return classic(why);
  renderer_->setLooks(eryriLooks_.get());
  eryriOn_ = true;
#endif
}

std::string App::joinedText(const std::string& kind) {
  std::vector<Script::Joined> others;
  for (size_t k = 1; k < worlds_.size(); k++) others.push_back({worlds_[k].x, worlds_[k].z, readText(worlds_[k].dir + kind + ".json")});
  return script_->joined(kind, readText(worlds_[0].dir + kind + ".json"), others);
}

App::SectorData App::readSector(std::string dir, Pack::Place at) {
  SectorData data;
  data.at = at;
  const auto sj = nlohmann::json::parse(readText(dir + "sector.json"));
  for (const auto& t : sj.at("tiles")) data.tiles.emplace_back(t.at(0).get<int>(), t.at(1).get<int>());
  auto binary = [&](const char* name, auto& dest) {
    std::ifstream file(filePath(dir + name), std::ios::binary | std::ios::ate);
    const auto bytes = file.tellg();
    if (bytes < 0 || size_t(bytes) % sizeof(dest[0])) throw std::runtime_error("Invalid sector file " + dir + name);
    dest.resize(size_t(bytes) / sizeof(dest[0]));
    file.seekg(0);
    if (bytes > 0 && !file.read(reinterpret_cast<char*>(dest.data()), bytes))
      throw std::runtime_error("Short sector read " + dir + name);
  };
  for (auto& [tx, tz] : data.tiles) tx += int(std::lround(at.x / 256)), tz += int(std::lround(at.z / 256));
  binary("floor.bin", data.heights);
  binary("solids.bin", data.solids);
  data.decks = readText(dir + "decks.json");
  data.roads = readText(dir + "roads-public.json");
  data.buildings = readText(dir + "buildings.json");
  return data;
}

void App::adoptSector(const std::string& key, SectorData data) {
  pack_->addFloor(data.tiles, data.heights);
  sectorTiles_[key] = std::move(data.tiles);
  script_->addSector(key, data.solids, data.decks, data.roads, data.buildings, data.at.x, data.at.z);
}

App::SectorData App::sectorAt(const std::string& key) {
  const auto from = sectorFrom_.find(key);
  if (from == sectorFrom_.end()) return readSector(worldDir_ + "sectors/" + key + "/", worlds_[0]);
  const Pack::Place& at = worlds_[size_t(from->second.first)];
  return readSector(at.dir + "sectors/" + from->second.second + "/", at);
}

#ifndef __SWITCH__
// One read in flight. The worker owns its bytes and never touches QuickJS
// or the live floor. A cancelled read is discarded when it finishes.
void App::pumpSector() {
  if (sectorRead_.valid()) {
    if (sectorRead_.wait_for(std::chrono::seconds(0)) != std::future_status::ready) return;
    auto data = sectorRead_.get();
    if (!readingKey_.empty()) adoptSector(readingKey_, std::move(data));
    readingKey_.clear();
  }
  if (!waitingSectors_.empty()) {
    readingKey_ = waitingSectors_.front();
    waitingSectors_.erase(waitingSectors_.begin());
    sectorRead_ = std::async(std::launch::async, [this, key = readingKey_] { return sectorAt(key); });
  }
}
#endif

void App::holdSectors(float x, float z, bool now) {
  const auto tRead = std::chrono::steady_clock::now();
  const nlohmann::json j = nlohmann::json::parse(script_->sectorUpdate(x, z), nullptr, false);
  if (!j.is_object()) return;
  bool changed = false;
  for (const auto& k : j.value("drop", nlohmann::json::array())) {
    const std::string key = k.get<std::string>();
#ifndef __SWITCH__
    if (readingKey_ == key) readingKey_.clear();
    waitingSectors_.erase(std::remove(waitingSectors_.begin(), waitingSectors_.end(), key), waitingSectors_.end());
#endif
    if (!sectorTiles_.count(key)) continue;
    script_->dropSector(key);
    pack_->dropFloor(sectorTiles_[key]);
    sectorTiles_.erase(key);
    changed = true;
  }
  for (const auto& k : j.value("fetch", nlohmann::json::array())) {
    const std::string key = k.get<std::string>();
#ifndef __SWITCH__
    if (!now) {
      waitingSectors_.push_back(key);
      continue;
    }
#endif
    adoptSector(key, sectorAt(key));
    changed = true;
  }
  if (changed) std::printf("sectors: read in %.0f ms\n", std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - tRead).count());
  // (a sector read is indexed a slice a frame, by stream: sectorWork; at the start, all at once)
  if (now) relayerIfReady(0);
}

std::string App::memoryReport() const {
  char out[160];
  std::snprintf(out, sizeof out, "script heap %.0f MB, GPU buffers %.0f MB, floor %.0f MB, %zu sectors", double(script_->heapBytes()) / 1048576.0,
                double(gpuBytes) / 1048576.0, double(pack_->floorBytes()) / 1048576.0, sectorTiles_.size());
  return std::string(out) + "; " + script_->heapReport();
}

void App::relayerIfReady(double ms) {
  if (!script_->sectorWork(ms)) return;
  const auto t0 = std::chrono::steady_clock::now();
  // (finer buckets than the web game's 256 m: each collision test then looks at far fewer footprints)
  script_->relayerSectors(32);
  std::printf("sectors: %zu held, merged in %.0f ms\n", sectorTiles_.size(), std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count());
}

// Same shoulder and approach transitions as src/world/railBed.ts for existing packs.
float App::cutBed(float x, float z, float terrain) const {
  if (railProfile_.empty() || z < railProfile_.front().z || z > railProfile_.back().z) return terrain;
  for (size_t i=1; i<railProfile_.size(); ++i) {
    const auto& a = railProfile_[i-1];
    const auto& b = railProfile_[i];
    if (z > b.z) continue;
    const auto p = glm::mix(a,b,(z-a.z)/(b.z-a.z));
    const float weight = std::min({1.f,(11-std::abs(x-p.x))/4,(z-railProfile_.front().z)/25,(railProfile_.back().z-z)/25});
    if (weight > 0) return terrain + weight * std::min(0.f,p.y-terrain);
    break;
  }
  return terrain;
}

float App::floorAt(float x, float z) const {
  const float h = pack_->floorAt(x, z);
  return std::isnan(h) ? seaLevel_ : cutBed(x,z,h);
}

int App::lookOf(const PackMesh& pm) const {
  // (found once per mesh, by its name, then kept)
  if (pm.lookId == -2) pm.lookId = looks_ ? looks_->index(pm.look) : -1;
  return pm.lookId;
}

void App::upload(LoadedUnit& l) {
  pack_->adopt(l);  // (its meshes, read with it, kept with it while it's loaded)
  Unit& u = units_[size_t(l.unit)];
  const PackUnit& pu = pack_->units()[size_t(l.unit)];
  u.drawn.resize(pu.meshes.size());
  for (size_t k = 0; k < pu.meshes.size(); k++) {
    // Legacy bridge batches store each slab or pier as 12 consecutive
    // triangles. Collapse only narrow vertical boxes inside a clear span.
    const auto& mesh = pu.meshes[k];
    auto& vertices = l.geometry[k].v;
    if (mesh.lod && !railProfile_.empty() && mesh.hi.z >= railProfile_.front().z && mesh.lo.z <= railProfile_.back().z) {
      for (size_t i=1; i<railProfile_.size(); ++i) {
        if (mesh.hi.x < std::min(railProfile_[i-1].x,railProfile_[i].x)-11 ||
            mesh.lo.x > std::max(railProfile_[i-1].x,railProfile_[i].x)+11) continue;
        for (auto& v : vertices)
          v.y = cutBed(v.x+mesh.matrix[3].x,v.z+mesh.matrix[3].z,v.y);
        break;
      }
    }
    if (mesh.name == "bridges" && !mesh.indices && vertices.size() % 36 == 0) {
      const auto cuts = nlohmann::json::parse(script_->text("RAIL_CUTTINGS"), nullptr, false);
      if (cuts.is_array()) for (const auto& cut : cuts) {
        const float x = cut.at("x"), z = cut.at("z"), w = cut.at("halfWidth"), h = cut.at("halfLength");
        for (size_t i = 0; i < vertices.size(); i += 36) {
          const auto& a = vertices[i];
          if (std::abs(a.x - x) > w || std::abs(a.z - z) > h) continue;
          glm::vec3 lo(a.x, a.y, a.z), hi = lo;
          for (size_t j = i + 1; j < i + 36; ++j) {
            const auto& v = vertices[j];
            const glm::vec3 p(v.x, v.y, v.z);
            lo = glm::min(lo, p);
            hi = glm::max(hi, p);
          }
          if (hi.x-lo.x < 3 && hi.z-lo.z < 3 && hi.y-lo.y > 1.4f)
            std::fill(vertices.begin()+i+1, vertices.begin()+i+36, a);
        }
      }
    }
    u.drawn[k].mesh.upload(l.geometry[k]);
    u.drawn[k].mesh.twoSided = pu.meshes[k].twoSided;
    if (!l.instances[k].empty()) u.drawn[k].instanced.upload(u.drawn[k].mesh, l.instances[k], l.tints[k]);
    if (k < l.far.size() && !l.far[k].empty()) {
      u.drawn[k].farMesh.upload(l.far[k]);
      u.drawn[k].farInstanced.upload(u.drawn[k].farMesh, l.instances[k], l.tints[k]);
    }
  }
  u.state = Unit::In;
}

void App::stream(float x, float z) {
  const auto tSectors = std::chrono::steady_clock::now();
  // a world in sectors: those round you held, looked at twice a second
  if (sectored_ && (sinceSectors_ += 1.0f / 60) >= 0.5f) {
    sinceSectors_ = 0;
    holdSectors(x, z, false);
  }
#ifndef __SWITCH__
  if (sectored_) pumpSector();
#endif
  // a few milliseconds a frame indexing the sectors read
  if (sectored_) relayerIfReady(view_.flying || detailPressure_ > 0.25f ? 2.0 : SECTOR_WORK_MS);
  sectorMs_ = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - tSectors).count();
  // what the loader has read since
  pack_->around(x, z);
  LoadedUnit l;
  const auto t0 = std::chrono::steady_clock::now();
  const double budget = view_.flying ? 1.5 : missingNear_ > 0 ? UPLOAD_NEAR_MS : UPLOAD_MS;
  // Always advance the queue, but do not start another upload after an
  // expensive first unit. Preserve catch-up throughput after teleporting.
  const int limit = view_.flying ? 1 : missingNear_ ? 32 : UPLOADS_PER_FRAME;
  for (int n = 0; n < limit; ++n) {
    if (n && std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count() >= budget) break;
    if (!pack_->take(l)) break;
    upload(l);
    uploads_++;
  }
  uploadMs_ = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
  if (const std::string e = pack_->error(); !e.empty()) throw std::runtime_error("world: " + e);
  // A change to render distance invalidates the candidate list above this fast path.
  // Sector work, the loader, and the view frustum still run each frame.
  if (haveCandidates_ && !uploads_ && streamedX_ == x && streamedZ_ == z && streamedLod_ == flightLod_) return;
  streamedLod_ = flightLod_;
  streamedX_ = x;
  streamedZ_ = z;
  const auto& units = pack_->units();
  for (int k : hiddenStandIns_) units_[size_t(k)].shown = true;
  hiddenStandIns_.clear();
  if (!haveCandidates_ || std::hypot(x - candidatesX_, z - candidatesZ_) >= STREAM_MARGIN) {
    candidatesX_ = x;
    candidatesZ_ = z;
    haveCandidates_ = true;
    candidates_.clear();
    // Include active units across a jump so they can be released or cancelled.
    auto active = activeUnits_.begin();
    for (const Reach& r : distances_) {
      const bool held = active != activeUnits_.end() && *active == r.id;
      if (held) ++active;
      const float dx = r.x - x, dz = r.z - z, limit = r.range * renderDistance_ + STREAM_MARGIN + 1;
      if (held || dx * dx + dz * dz <= limit * limit) candidates_.push_back(r);
    }
  }
  activeUnits_.clear();
  int missing = 0, missingNear = 0;  // units in range not read in yet, and those of them round you
  for (const Reach& pu : candidates_) {
    const int ki = pu.id;
    const size_t k = size_t(ki);
    Unit& u = units_[k];
    const float dx = pu.x - x, dz = pu.z - z, d2 = dx * dx + dz * dz;
    float range = pu.range * renderDistance_;
    const float release = range * FREE_FACTOR + FREE_MARGIN;
    // Only shorten the range of detail with a coarser terrain replacement.
    // Keep the original eviction radius to avoid churn while banking.
    if (flightLod_ > 0 && units[k].kind == PackUnit::Chunk && units[k].standIn >= 0 && range > NEAR_YOU)
      range = glm::mix(range, std::max(NEAR_YOU, range * 0.62f), flightLod_);
    if (d2 <= range * range) {
      if (u.state == Unit::Out) {
        u.state = Unit::Loading;
        pack_->request(int(k));
      }
      u.shown = u.state == Unit::In;
      if (!u.shown) missing++, missingNear += d2 <= NEAR_YOU * NEAR_YOU;
    } else {
      u.shown = false;
      if (u.state == Unit::In && d2 > release * release) {
        for (Drawn& dr : u.drawn) {
          dr.instanced.free();
          dr.mesh.free();
          dr.farInstanced.free();
          dr.farMesh.free();
        }
        u.drawn.clear();
        pack_->forget(int(k));
        u.state = Unit::Out;
      } else if (u.state == Unit::Loading && d2 > release * release && pack_->cancel(int(k)))
        u.state = Unit::Out;
    }
    if (u.state != Unit::Out || u.shown) activeUnits_.push_back(ki);
  }
  missingNear_ = missingNear;
  // how long the world took to come in after a jump, to the log
  if (jumped_ == std::chrono::steady_clock::time_point{} && missing > 200) jumped_ = std::chrono::steady_clock::now(), nearIn_ = false;
  if (jumped_ != std::chrono::steady_clock::time_point{}) {
    const double s = std::chrono::duration<double>(std::chrono::steady_clock::now() - jumped_).count();
    if (!nearIn_ && missingNear == 0) nearIn_ = true, std::printf("streamed: all within %.0f m in %.1f s\n", NEAR_YOU, s);
    if (missing == 0) std::printf("streamed: all in range in %.1f s\n", s), jumped_ = {};
  }
  // a tile's coarser ground shows wherever its finer doesn't: a unit read in and in range hides what it stands over,
  // and what that stands over (a chunk read before its tile's 8 m ground hides the 16 m under it too)
  for (int ki : activeUnits_) {
    const PackUnit& pu = units[size_t(ki)];
    if (pu.standIn < 0 || !units_[size_t(ki)].shown) continue;
    for (int s = pu.standIn; s >= 0; s = units[size_t(s)].standIn)
      if (units_[size_t(s)].shown) {
        units_[size_t(s)].shown = false;
        hiddenStandIns_.push_back(s);
      }
  }
}

void App::frame(const PadInput& input, float dt, int width, int height) {
  const PadInput idle{};
  const PadInput& pad = bigOpen_ && !menu_.open && mapSearch(input, width, height) ? idle : input;
  using Clock = std::chrono::steady_clock;
  const auto ms = [](Clock::time_point a, Clock::time_point b) { return std::chrono::duration<double, std::milli>(b - a).count(); };
  const auto f0 = Clock::now();
  auto f1 = f0, f2 = f0, f3 = f0;
  // a keyboard's keys, pressed and held, as the menu's and the large map's moves (the rules see them as
  // they are, for what you're doing): the arrows and W A S D
  bool kUp = false, kDown = false, kLeft = false, kRight = false;
  for (const auto& k : pad.keysPressed) {
    kUp |= k == "lookUp" || k == "forward";
    kDown |= k == "lookDown" || k == "back";
    kLeft |= k == "lookLeft" || k == "left";
    kRight |= k == "lookRight" || k == "right";
  }
  float heldX = 0, heldY = 0;
  for (const auto& k : pad.keysHeld) {
    if (k == "left" || k == "lookLeft") heldX -= 1;
    if (k == "right" || k == "lookRight") heldX += 1;
    if (k == "forward" || k == "lookUp") heldY -= 1;
    if (k == "back" || k == "lookDown") heldY += 1;
  }
  heldX = std::clamp(heldX, -1.0f, 1.0f);
  heldY = std::clamp(heldY, -1.0f, 1.0f);
  // Esc on a keyboard, as the web game's: back a page in the menu (+ on a controller shuts it), and puts away
  // a conversation, the bar, the garage's offer or the timetable rather than opening the menu over them
  const bool esc = std::find(pad.keysPressed.begin(), pad.keysPressed.end(), "escape") != pad.keysPressed.end();
  // Trigger pressure drives continuous UI motion. Require release before returning to gameplay.
  const bool uiOpen = menu_.open || bigOpen_;
  uiRT_ = (uiOpen || uiRT_) && input.throttle > 0.12f;
  uiLT_ = (uiOpen || uiLT_) && input.brake > 0.12f;
  const auto pressure = [](float v) { return std::clamp((v - 0.12f) / 0.88f, 0.f, 1.f); };
  const float travel = (pressure(pad.throttle) - pressure(pad.brake)) * std::clamp(dt, 0.f, 0.1f);
  const bool escBack = esc && menu_.open && !menu_.h1;
  const bool escDialog = esc && !menu_.open && (view_.talkPick >= 0 || !view_.panel.empty());
  // the menu with a mouse: the button under the pointer is highlighted when it moves over it, a click presses
  // it (on a slider, sets it where it's clicked), and the wheel moves up and down the page
  if (menu_.open) {
    const MenuHit* hit = nullptr;
    for (const auto& h : menuHits_)
      if (pad.pointerX >= h.x && pad.pointerX <= h.x + h.w && pad.pointerY >= h.y && pad.pointerY <= h.y + h.h) hit = &h;
    const float wheel = pad.menuWheel + pad.wheel;
    if (menu_.portrait > 0)
      menu_.portraitZoom = script_->turnPreview(travel, pad.lookX, pad.lookY, std::clamp(dt, 0.f, 0.1f));
    else if (menuLimit_ > 0) menuScroll_ += travel * 560.f;
    const bool moved = !wheel && (pad.pointerX != pointerX_ || pad.pointerY != pointerY_);
    if (wheel && menuLimit_ > 0) menuScroll_ -= wheel * 50.f;
    else if (wheel) {
      // (all of the page showing already: there's nothing to scroll, so it moves the highlight, a row a click)
      if (wheel * menuClicks_ < 0) menuClicks_ = 0;
      menuClicks_ += wheel;
      const int rows = std::clamp(int(menuClicks_), -1, 1);
      menuClicks_ = rows ? 0 : menuClicks_;
      const int to = rows > 0 ? focusAbove_ : rows < 0 ? focusBelow_ : -1;
      if (to >= 0) {
        script_->menuCommand("focus:" + std::to_string(to));
        menu_ = script_->menuView();
      }
    }
    if (hit && (moved || pad.click)) script_->menuCommand("focus:" + std::to_string(hit->focus));
    if (hit && pad.click) {
      if (hit->slider && hit->trackW > 0)
        script_->menuCommand("slide:" + std::to_string(std::clamp((pad.pointerX - hit->trackX) / hit->trackW, 0.0f, 1.0f)));
      else script_->menuCommand("choose");
    }
    if (hit && (moved || pad.click)) menu_ = script_->menuView();
    if (pad.click) applyVideo();
  }
  pointerX_ = pad.pointerX;
  pointerY_ = pad.pointerY;
  keyboard_ = pad.keyboard;
  // the menu: + opens and shuts it; while it's open the game stands still
  const bool mUp = pad.up || kUp, mDown = pad.down || kDown, mLeft = pad.left || kLeft, mRight = pad.right || kRight;
  const char* cmd = escBack ? "back" : pad.plus && !escDialog ? "toggle" : !menu_.open ? nullptr : pad.b ? "back" : pad.a ? "choose" : mUp ? "up" : mDown ? "down" : mLeft ? "left" : mRight ? "right" : nullptr;
  if (cmd) {
    const int target = !std::strcmp(cmd, "up") ? focusAbove_ : !std::strcmp(cmd, "down") ? focusBelow_ : -1;
    if (target < 0 && (!std::strcmp(cmd, "up") || !std::strcmp(cmd, "down")) &&
        std::none_of(menu_.items.begin(), menu_.items.end(), [](const auto& i) { return !i.done && i.kind != "note"; }))
      menuScroll_ += mUp ? -50.f : 50.f;
    else if (target >= 0) script_->menuCommand("focus:" + std::to_string(target));
    else script_->menuCommand(cmd);
    revealFocus_ = true;
    menu_ = script_->menuView();
    applyVideo();  // (the renderer, if it's just been changed)
  }
  if (!menu_.open) scrollPage_.clear();
  // the large map (D-pad up, as the web pad's): the left stick moves it, the D-pad's left and right zoom,
  // A brings it back to you, X takes you to its middle, B or D-pad up closes it; the game goes on
  PadInput in = pad;
  if (uiRT_) in.throttle = 0;
  if (uiLT_) in.brake = 0;
  if (escDialog) {
    in.plus = false;
    in.b = true;  // (B puts each of them away)
  }
  if (pad.cornerMap) cornerShown_ = !cornerShown_;
  // the mouse wheel off the large map: the rules' scroll (the weapon in the wheel's slot)
  if (pad.wheel && !bigOpen_ && !menu_.open) in.keysPressed.push_back(pad.wheel > 0 ? "wheelUp" : "wheelDown");
  if (!menu_.open) {
    if (!bigOpen_ && pad.up && view_.talkPick < 0) {
      bigOpen_ = true;
      bigPanned_ = false;
      in.up = false;
      in.throttle = in.brake = 0;
    } else if (bigOpen_) {
      if (pad.b || pad.up) bigOpen_ = false;
      const float bigMax = std::max(12000.0f, map_->extent());  // (out to the whole world, as the web map: the six counties' 100 km and more)
      if (pad.left) bigRange_ = std::min(bigMax, bigRange_ * 1.25f);
      if (pad.right) bigRange_ = std::max(200.0f, bigRange_ * 0.8f);
      const float zoom = pad.zoom + pad.wheel + travel * 8.f;
      if (zoom) bigRange_ = std::clamp(bigRange_ * std::pow(0.8f, zoom), 200.0f, bigMax);
      if (pad.a) bigPanned_ = false;
      // the mouse: drag the map round (the ground follows the pointer)
      if (pad.drag && pad.pointerX >= 0 && dragFromX_ >= 0) {
        const float perPixel = bigRange_ / std::max(1.0f, bigMapWidth_);
        if (!bigPanned_) {
          bigX_ = view_.x;
          bigZ_ = view_.z;
          bigPanned_ = true;
        }
        bigX_ -= (pad.pointerX - dragFromX_) * perPixel;
        bigZ_ -= (pad.pointerY - dragFromY_) * perPixel;
      }
      dragFromX_ = pad.drag ? pad.pointerX : -1;
      dragFromY_ = pad.drag ? pad.pointerY : -1;
      const float dz = 0.15f;
      const float panX = std::clamp(pad.moveX + heldX, -1.0f, 1.0f), panY = std::clamp(pad.moveY + heldY, -1.0f, 1.0f);  // (the stick, or W A S D / the arrows)
      if (std::fabs(panX) > dz || std::fabs(panY) > dz) {
        if (!bigPanned_) {
          bigX_ = view_.x;
          bigZ_ = view_.z;
          bigPanned_ = true;
        }
        bigX_ += panX * dt * bigRange_ * 0.6f;
        bigZ_ += panY * dt * bigRange_ * 0.6f;
      }
      // a right-click on the map: a waypoint there, or cleared if it's on it; Y (E) the same at the map's middle
      // (src/ui/waypoint.ts, as the web game's)
      const float perPx = bigRange_ / std::max(1.0f, bigMapWidth_);
      const float mcx = bigPanned_ ? bigX_ : view_.x, mcz = bigPanned_ ? bigZ_ : view_.z;
      if (pad.rightClick && pad.pointerX >= bigMapX0_ && pad.pointerX <= bigMapX0_ + bigMapWidth_ && pad.pointerY >= bigMapY0_ && pad.pointerY <= bigMapY0_ + bigMapHeight_)
        script_->waypointAt(mcx + (pad.pointerX - (bigMapX0_ + bigMapWidth_ / 2)) * perPx, mcz + (pad.pointerY - (bigMapY0_ + bigMapHeight_ / 2)) * perPx, bigRange_ / 40);
      else if (pad.use)  // (Y; E presses it)
        script_->waypointAt(mcx, mcz, bigRange_ / 40);
      // a double-click on the map: you, at the spot under the pointer (the web game's)
      if (pad.doubleClick && pad.pointerX >= bigMapX0_ && pad.pointerX <= bigMapX0_ + bigMapWidth_ && pad.pointerY >= bigMapY0_ && pad.pointerY <= bigMapY0_ + bigMapHeight_) {
        const float perPixel = bigRange_ / std::max(1.0f, bigMapWidth_);
        const float cx = bigPanned_ ? bigX_ : view_.x, cz = bigPanned_ ? bigZ_ : view_.z;
        script_->teleport(cx + (pad.pointerX - (bigMapX0_ + bigMapWidth_ / 2)) * perPixel, cz + (pad.pointerY - (bigMapY0_ + bigMapHeight_ / 2)) * perPixel);
        bigOpen_ = false;
      } else if (pad.x) {
        script_->teleport(bigPanned_ ? bigX_ : view_.x, bigPanned_ ? bigZ_ : view_.z);
        bigOpen_ = false;
      }
      in = PadInput{};  // the map has the controller
      in.lookX = pad.lookX;
      in.lookY = pad.lookY;
    }
  }
  if (!menu_.open) {
    const std::string was = view_.place;
    view_ = script_->step(in, std::min(dt, 0.1f));
    // flown past this region's edge: what you carry left for the next (travel.json), where you're going said for a
    // moment, then the host starts it (travelTo)
    if (travelGoing_.empty()) {
      const std::string out = script_->travelPending();
      if (!out.empty()) {
        const nlohmann::json j = nlohmann::json::parse(out, nullptr, false);
        if (j.is_object() && j.contains("to")) {
          std::ofstream(filePath(saveDir_ + "travel.json"), std::ios::binary) << out;
          travelGoing_ = j["to"].get<std::string>();
          travelClock_ = 0;
        }
      }
    } else {
      // leaving: the fade to black, the flight between over the clouds, then the host starts the other region
      crossing_ = script_->crossingFrame(travelClock_ += dt, float(screenW_));
      // (as soon as you're up over the clouds: the flight goes on over the other region's loading, main.cpp)
      if ((crossing_.go || crossing_.scene >= 1) && travelTo_.empty()) travelTo_ = travelGoing_;
    }
    // arriving: in from black over a second and a half
    fade_ = std::max(0.0f, fade_ - dt / 1.5f);
    f1 = Clock::now();
    if (view_.place != was) std::printf("%s\n", view_.place.c_str());
    sky_ = script_->tickSky(std::min(dt, 0.1f));
    if (sky_.lightning) lightning_ = 0.12f;
    lightning_ = std::max(0.0f, lightning_ - dt);
    // the command console: from the menu, a line on the Switch's keyboard, run by the web game's commands
    if (script_->wantsConsole() && askText_) {
      const std::string line = askText_("Chat or /help for commands");
      if (!line.empty()) submitLine(line);
    }
    if (!pendingCommands_.empty() && worldReady()) {
      for (const auto& c : pendingCommands_) runConsole(c);
      pendingCommands_.clear();
    }
    consoleFor_ = std::max(0.0f, consoleFor_ - dt);
    saveAge_ += dt;
    if (saveAge_ > 2) {
      script_->saveGame();
      saveAge_ = 0;
    }
    boardsAge_ += dt;
    if (boardsAge_ > 1) {
      boards_ = script_->boards(view_.x, view_.z);
      boardsAge_ = 0;
    }
    marksAge_ += dt;
    if (marksAge_ > 0.25f) {
      marks_ = script_->mapMarks();
      way_ = script_->mapWay();
      marksAge_ = 0;
    }
    const auto tp = std::chrono::steady_clock::now();
    f2 = tp;
    const auto shapes = script_->stepTown(view_.x, view_.z, std::min(dt, 0.1f), sky_.minutes, view_.camX, view_.camZ, sky_.lampsOn);
    const auto tu = std::chrono::steady_clock::now();
    for (size_t k = 0; k < shapes.size() && k < town_.size(); k++) town_[k].update(townShapes_[k], shapes[k].matrices, shapes[k].colours);
    townMs_ += std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - tp).count();
    townUploadMs_ += std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - tu).count();
    if (++townFrames_ == 1800) {
      std::printf("town: %.2f ms a frame (of it, uploading the instances %.2f ms)\n", townMs_ / townFrames_, townUploadMs_ / townFrames_);
      townMs_ = 0;
      townUploadMs_ = 0;
      townFrames_ = 0;
    }
    f3 = Clock::now();
  } else
    f1 = f2 = f3 = Clock::now();
  // what's sounding now (with the menu up, only its own)
  if (playVoices_) {
    const std::vector<float> voices = script_->soundFrame(std::min(dt, 0.1f), menu_.open, pad.away);
    playVoices_(voices.data(), voices.size() / kVoiceNumbers);
    soundMs_ += std::chrono::duration<double, std::milli>(Clock::now() - f3).count();
    if (++soundFrames_ == 1800) {
      std::printf("sound: %.2f ms a frame\n", soundMs_ / soundFrames_);
      soundMs_ = 0;
      soundFrames_ = 0;
    }
  }
  // Altitude above local terrain, not sea level. Ease changes over ridges.
  const float clearance = view_.camY - floorAt(view_.camX, view_.camZ);
  // Ignore menu edits and isolated stalls. Recover more slowly than we
  // back off, keeping near detail and the normal cache eviction radius.
  if (!menu_.open && dt > 0 && dt < 0.1f) {
    if (dt > frameBudget_ * 1.14f) detailPressure_ = std::min(1.f, detailPressure_ + dt * 0.85f);
    else if (dt < frameBudget_ * 1.05f) detailPressure_ = std::max(0.f, detailPressure_ - dt * 0.15f);
  }
  const float altitude = view_.flying ? glm::smoothstep(25.f, 180.f, clearance) : 0.f;
  const float wanted = std::max(altitude, 0.65f * glm::smoothstep(0.12f, 1.f, detailPressure_));
  flightLod_ = glm::mix(flightLod_, wanted, 1.f - std::exp(-3.f * dt));
  if (std::abs(flightLod_ - wanted) < 0.001f) flightLod_ = wanted;
  stream(view_.x, view_.z);

  Frame f;
  glm::vec3 eye(view_.camX, view_.camY, view_.camZ);
  // an earthquake: the camera shakes, as the web game's
  float roll = view_.roll;
  if (sky_.quake > 0 && !menu_.open) {  // (nothing shakes behind the menu)
    auto jitter = [] { return float(std::rand()) / float(RAND_MAX) - 0.5f; };
    eye.x += jitter() * sky_.quake;
    eye.y += jitter() * sky_.quake;
    roll += jitter() * sky_.quake * 0.05f;
  }
  // what you've taken: the view sways (a roll, a breathing field of view), as the web game's camera
  const glm::mat4 proj = glm::perspective(glm::radians(60.0f * view_.fovScale), float(width) / float(std::max(height, 1)), view_.nearPlane, 30000.0f);
  const glm::vec3 look(view_.lookX, view_.lookY, view_.lookZ);
  // (the rules' own up when they give one: the aircraft's chase camera, never along the view in a loop)
  const glm::vec3 given(view_.upX, view_.upY, view_.upZ);
  const glm::vec4 sky = glm::length(given) > 0.5f ? glm::vec4(glm::normalize(given), 0) : glm::vec4(0, 1, 0, 0);
  const glm::vec3 up = glm::vec3(glm::rotate(glm::mat4(1), roll, glm::normalize(look - eye)) * sky);
  f.viewProj = proj * glm::lookAt(eye, look, up);
  f.viewProjRel = proj * glm::lookAt(glm::vec3(0), look - eye, up);  // (the meshes are drawn camera-relative)
  viewProj_ = f.viewProj;
  f.eye = eye;
  // the light, from the web game's sky: the sun where the clock puts it, the weather's haze
  f.sunDir = glm::normalize(glm::vec3(sky_.sunX, std::max(sky_.sunY, 0.05f), sky_.sunZ));
  // lightning lights everything, a moment (the web game's exposure, 3.5 times)
  const float bolt = lightning_ > 0 && !menu_.open ? 3.5f : 1.0f;  // (a flash caught as the menu opened stays out)
  f.solar = glm::vec3(sky_.sunX, sky_.sunY, sky_.sunZ);
  f.cover = sky_.cover;
  f.mist = glm::smoothstep(0.00014f, 0.0012f, sky_.fog) * std::exp(-std::max(eye.y - seaLevel_, 0.0f) / 150.f);
  f.flash = bolt;
  f.sun = sky_.sunStrength * bolt;
  f.ambient = std::min(1.0f, sky_.ambient * bolt);
  f.night = sky_.night;
  f.treeFalls = view_.treeFalls;
  f.paneHits = view_.paneHits;
  f.lamps = sky_.lampsOn;
  if (f.lamps && view_.headlights) {
    f.beam = glm::vec4(view_.x, view_.y, view_.z, 55.f);
    f.forward = glm::vec3(-std::sin(view_.beamYaw), std::sin(view_.beamPitch), -std::cos(view_.beamYaw));
  }
  const glm::vec3 day = glm::mix(rgb(0xa9c4dc), rgb(0x9aa3ab), std::min(1.0f, sky_.rain + sky_.fog * 1500));
  f.sky = glm::mix(day, rgb(0x0b1424), sky_.night);
  f.fogBeta = sky_.fogBeta;
  f.fogHeight = std::max(sky_.fogHeight, 1.0f);
  f.seaLevel = seaLevel_;
  f.time = float(std::chrono::duration<double>(std::chrono::steady_clock::now() - started_).count());
  // the ground round the camera, for the water's depth (waterLook.ts groundWindow and windowStale, the same
  // numbers): filled again once the camera's a quarter of it from its middle
  {
    const int n = int(script_->look("WATER_WINDOW_SIZE"));
    const float step = float(script_->look("WATER_WINDOW_STEP"));
    if (n > 0 && step > 0 && (!groundFilled_ || std::max(std::abs(eye.x - groundAt_.x), std::abs(eye.z - groundAt_.y)) > n * step / 4)) {
      const float x0 = std::floor(eye.x / step) * step - n / 2 * step, z0 = std::floor(eye.z / step) * step - n / 2 * step;
      std::vector<float> h(size_t(n) * size_t(n));
      for (int j = 0; j < n; j++)
        for (int i = 0; i < n; i++) {
          const float g = pack_->floorAt(x0 + (i + 0.5f) * step, z0 + (j + 0.5f) * step);
          h[size_t(j) * size_t(n) + size_t(i)] = std::isnan(g) ? -10000.0f : g;  // (off the map: the open sea, deep)
        }
      renderer_->setGround(h, n, x0, z0, step);
      groundAt_ = glm::vec2(eye.x, eye.z);
      groundFilled_ = true;
    }
  }
  // Scale only the 3D scene. Text, markers and the map always use the
  // drawable resolution. Match the web budget on Retina and 4K screens.
  const float scale = view_.sceneScale > 0 ? view_.sceneScale * std::min({1.f, 1920.f / std::max(1, width), 1080.f / std::max(1, height)}) : 1.f;
  const int rw = std::max(1, int(std::round(width * scale))), rh = std::max(1, int(std::round(height * scale)));
  const bool preview = menu_.open && menu_.portrait > 0;
  if (preview) {
    // A fixed, well-lit fitting room. Never move the player or stream a
    // different part of the world just to look at their clothes.
    const float aspect = float(width) / std::max(1, height);
    const float z = menu_.portraitZoom;
    const float y = z <= 1 ? 0.92f + 0.25f*z : 1.17f + 0.48f*std::min(1.f,z-1);
    const float distance = z <= 1 ? 3.96f - 1.43f*z : 2.53f - 1.48f*(z-1);
    f.eye = glm::vec3(0, y, -distance / std::min(1.f, aspect));
    auto lens = glm::perspective(glm::radians(30.f), aspect, 0.02f, 12.f);
    lens[2][0] = 0.46f;
    f.viewProjRel = lens * glm::lookAt(glm::vec3(0), glm::vec3(0,0,1), glm::vec3(0,1,0));
    f.sky = glm::vec3(0.052f,0.073f,0.096f);
    f.sunDir = glm::normalize(glm::vec3(2,3,-4));
    f.sun = 2.1f;
    f.ambient = 1.5f;
    f.night = f.fogBeta = 0;
    f.lamps = false;
  }
  const bool filtered = !preview && (view_.filtered() || scale < 1);
  if (filtered) post_.begin(rw, rh);
  renderer_->begin(f, preview ? width : rw, preview ? height : rh);
  {
    // indoors: the ground not drawn in the room (a hill behind a house on a steep plot came up through it)
    float box[7];
    const bool in = !preview && script_->groundCut(box);
    renderer_->setCut(in, box);
  }

  if (!preview) {
  // up in a surge; shaded as water (the lakes are too, by their baked look)
  renderer_->draw(sea_, glm::translate(glm::mat4(1), glm::vec3(eye.x, sky_.floodRise, eye.z)), false, 0, looks_ ? looks_->index("water") : -1);
  const auto& units = pack_->units();
  // what's there from the start and what's near (the stream's), in the pack's order: never every unit of the map
  drawOrder_.clear();
  std::merge(fixedUnits_.begin(), fixedUnits_.end(), activeUnits_.begin(), activeUnits_.end(), std::back_inserter(drawOrder_));
  for (int ki : drawOrder_) {
    const size_t k = size_t(ki);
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
      if (pm.near && std::hypot(pm.nearX - view_.x, pm.nearZ - view_.z) >= pm.nearRange * renderDistance_ * (1.f - 0.32f * flightLod_)) continue;
      const bool big = pm.hi.x - pm.lo.x > BIG;
      // lost in the fog (at its nearest and highest point): not drawn; so in fog whole valleys go, while the
      // hills standing out of it stay
      if (!renderer_->visible(pm.lo, pm.hi, 30000)) continue;
      {
        const float dx = std::max({pm.lo.x - eye.x, 0.0f, eye.x - pm.hi.x}), dz = std::max({pm.lo.z - eye.z, 0.0f, eye.z - pm.hi.z});
        const float dy = std::max({pm.lo.y - eye.y, 0.0f, eye.y - pm.hi.y});
        if (fogAmount(f, std::sqrt(dx * dx + dy * dy + dz * dz), eye.y, pm.hi.y) > 0.997f) continue;
      }
      renderer_->cutGround(pm.name.rfind("tile", 0) == 0);
      if (pm.name.rfind("structure", 0) == 0) {
        // a castle: floodlit after dark (main.ts world.floodlit), its lamps placed the first time it's seen
        const float cx = (pm.lo.x + pm.hi.x) / 2, cz = (pm.lo.z + pm.hi.z) / 2;
        if (pm.name[9] == ':' && castlesSeen_.insert({int(pm.lo.x), int(pm.lo.z)}).second) script_->castleAt(pm.lo.x, pm.lo.z, pm.hi.x, pm.hi.z);
        renderer_->setFlood(cx, cz, floorAt(cx, cz), sky_.lampsOn ? std::min(1.f, 0.4f + sky_.night) : 0.f);
      } else renderer_->setFlood(0, 0, 0, 0);
      if (dr.instanced.count) {
        // trees past 300 m (their chunk's nearest edge): the cheap shape
        const float dx = std::max({pm.lo.x - eye.x, 0.0f, eye.x - pm.hi.x}), dz = std::max({pm.lo.z - eye.z, 0.0f, eye.z - pm.hi.z});
        bool trees = false;
        if (!f.treeFalls.empty() && pm.name.rfind("vegetation:trees", 0) == 0) {
          for (size_t i = 0; i + 3 < f.treeFalls.size() && f.treeFalls[i+3] > 0; i += 4) {
            const float x = f.treeFalls[i], z = f.treeFalls[i+1];
            if (x >= pm.lo.x - 1 && x <= pm.hi.x + 1 && z >= pm.lo.z - 1 && z <= pm.hi.z + 1) { trees = true; break; }
          }
        }
        if (dr.farInstanced.count && std::hypot(dx, dz) > (300 - 170 * flightLod_) * renderDistance_) renderer_->draw(dr.farInstanced, pm.matrix, 1, false, lookOf(pm), trees);
        else renderer_->draw(dr.instanced, pm.matrix, 1, false, lookOf(pm), trees);
      }
      else {
        // far ground coarser, as BOTW's: the grid drawn no finer than about a 75th of how far off its
        // nearest edge is (every 2nd, 4th or 8th point); the backdrop (100 m apart, no skirt, so one level
        // throughout, and only seen past the tiles) every 2nd (any coarser and it bulges up through the valleys)
        int lod = 0;
        if (!dr.mesh.lods.empty()) {
          if (big || dr.mesh.gridStep >= 50) lod = 1;
          else {
            const float dx = std::max({pm.lo.x - eye.x, 0.0f, eye.x - pm.hi.x}), dz = std::max({pm.lo.z - eye.z, 0.0f, eye.z - pm.hi.z});
            const float want = std::hypot(dx, dz) / ((75 - 25 * flightLod_) * renderDistance_) / std::max(dr.mesh.gridStep, 0.01f);
            lod = std::min(int(dr.mesh.lods.size()), want >= 8 ? 3 : want >= 4 ? 2 : want >= 2 ? 1 : 0);
          }
        }
        renderer_->draw(dr.mesh, pm.matrix, big, lod, lookOf(pm));
      }
    }
  }
  renderer_->setFlood(0, 0, 0, 0);
  renderer_->cutGround(false);  // (nothing after the world's units is ground)
  for (const Instanced& t : town_)
    if (t.count) renderer_->draw(t);
  renderer_->drawSky();
  } else renderer_->cutGround(false);
  const auto f4 = Clock::now();
  // you and your car, as the web game builds them
  {
    std::vector<Script::MoverShape> added;
    std::vector<Script::MoverDraw> draws;
    std::vector<int> gone;
    std::vector<Script::MoverSkin> skins;
    script_->moversFrame(added, draws, view_.camX, view_.camZ, &gone, &skins);
    moversScriptMs_ = std::chrono::duration<double, std::milli>(Clock::now() - f4).count();
    moversAdded_ = int(added.size());
    // shapes no longer in the scene: freed on the GPU
    for (int id : gone) {
      if (auto it = movers_.find(id); it != movers_.end()) {
        it->second.free();
        movers_.erase(it);
      }
      if (auto it = moverShapes_.find(id); it != moverShapes_.end()) {
        it->second.free();
        moverShapes_.erase(it);
      }
      bodies_.erase(id);
    }
    for (auto& a : added) {
      Geometry shape = fromArrays(a.shape.arrays, a.shape.hex, a.shape.glow);
      // (one that's changed its form, a skirt in a stride: into the buffers it has, which its copies draw from)
      if (moverShapes_[a.id].refill(shape)) continue;
      moverShapes_[a.id].upload(shape);
      moverShapes_[a.id].twoSided = a.shape.twoSided;
      moverShapes_[a.id].worldLook = looks_ && !a.look.empty() ? looks_->index(a.look) : -1;
      moverShapes_[a.id].surface = {a.shape.roughness, a.shape.metalness, a.shape.detailKind};
      if (!a.bone.empty()) bodies_[a.id] = {std::move(shape), {}, std::move(a.bone), std::move(a.share)};
    }
    // the bodies that have moved, bent to how they stand now
    for (const auto& s : skins)
      if (auto it = bodies_.find(s.id); it != bodies_.end()) {
        it->second.bend(s.matrices);
        moverShapes_[s.id].refill(it->second.posed);
      }
    for (auto& [id, inst] : movers_) inst.count = 0;
    // the solid ones first, then the see-through (flames, smoke) over them
    for (int pass = 0; pass < 2; pass++)
      for (const auto& d : draws) {
        if ((d.alpha < 1) != (pass == 1)) continue;
        auto shape = moverShapes_.find(d.id);
        if (shape == moverShapes_.end() || !shape->second.ready()) continue;
        if (shape->second.surface.z == 10) {  // (the lamps' pools: lit on the ground, not drawn)
          renderer_->setLamps(d.matrices, eye.x, eye.z);
          continue;
        }
        Instanced& inst = movers_[d.id];
        inst.update(shape->second, d.matrices, d.colours.size() * 16 == d.matrices.size() * 3 ? d.colours : std::vector<float>(d.matrices.size() / 16 * 3, 1.0f));
        renderer_->draw(inst, glm::mat4(1), d.alpha, d.unlit, shape->second.worldLook);
      }
  }
  const auto f5 = Clock::now();
  perf_.draws += renderer_->draws;
  perf_.triangles += renderer_->triangles;
  if (filtered) post_.end(view_.colour, view_.offset, view_.blur * scale, width, height);
  if (!preview) hud(width, height);
  if (!preview && bigOpen_) drawBigMap(width, height);
  if (menu_.open) drawMenu(width, height);
  const auto f6 = Clock::now();
  // a frame that took long enough to be seen: logged with where the time went (ARDUDWY_HITCHES)
  if (static const bool hitches = std::getenv("ARDUDWY_HITCHES") != nullptr; hitches) {
    const size_t due = script_->cleanUpDueAt();
    if (ms(f0, f6) > 10 || due != cleanUpDueAt_)
      std::printf("hitch: %.1f ms  script %.1f other %.1f town %.1f world %.1f (sectors %.1f, uploads %d, %.1f ms) movers %.1f (script %.1f, %d new) hud %.1f%s\n", ms(f0, f6),
                  ms(f0, f1), ms(f1, f2), ms(f2, f3), ms(f3, f4), sectorMs_, uploads_, uploadMs_, ms(f4, f5), moversScriptMs_, moversAdded_, ms(f5, f6),
                  due != cleanUpDueAt_ ? (" CLEAN-UP, next at " + std::to_string(due >> 20) + " MB").c_str() : "");
    cleanUpDueAt_ = due;
  }
  uploads_ = 0;
  uploadMs_ = 0;
  perf_.step += ms(f0, f1);
  perf_.other += ms(f1, f2);
  perf_.town += ms(f2, f3);
  perf_.world += ms(f3, f4);
  perf_.movers += ms(f4, f5);
  perf_.hud += ms(f5, f6);
  perf_.frame += dt * 1000;
  perf_.n++;
  perfAge_ += dt;
  if (perfAge_ >= 0.5f && perf_.n > 0) {
    const double n = perf_.n;
    char line[320];
    std::snprintf(line, sizeof line, "%.0f fps  %.1f ms  %.2fM triangles  %ld draws\nscript %.1f  town %.1f  other %.1f  world %.1f  movers %.1f  hud %.1f ms",
                  1000.0 / std::max(1e-3, perf_.frame / n), perf_.frame / n, perf_.triangles / n / 1e6, long(perf_.draws / n), perf_.step / n, perf_.town / n, perf_.other / n, perf_.world / n,
                  perf_.movers / n, perf_.hud / n);
    perfText_ = line;
    static int logged = 0;
    if (++logged % 10 == 0) std::printf("perf: %s\n", line);  // every five seconds, to the card's log
    perf_ = Perf{};
    perfAge_ = 0;
  }
  if (fade_ > 0) {
    text_->begin(width, height);
    if (crossing_.scene <= 0) text_->rect(0, 0, float(width), float(height), glm::vec3(0), fade_);
    text_->end();
    if (crossing_.scene > 0 && travelGoing_.empty()) {
      crossing_.scene = fade_;
      driftCrossing(crossing_, 1 / 60.0f, float(width));
      drawCrossing(*text_, crossing_, width, height, uiScale_);
    }
  }
  if (!travelGoing_.empty()) drawCrossing(*text_, crossing_, width, height, uiScale_);
  drawPerf(width, height);
}

std::string App::keymap() { return script_->keymap(); }

void App::benchView(float x, float z, float yaw, const std::string& time, const std::string& weather) {
  script_->teleport(x, z);
  script_->face(yaw);
  script_->command("time " + time);
  script_->command("weather " + weather);
}

void App::hud(int width, int height) {
  screenH_ = height;
  screenW_ = width;
  const HudView h = script_->hud();
  // the corner map, top right; under it where you are, the date, the time and the weather, as the web game's
  if (uiScale_ != h.scale) {
    uiScale_ = h.scale;
    revealFocus_ = true;
  }
  const float s = height / 720.0f * uiScale_;
  const float mapSize = 150 * s;
  drawBoards(width, height);  // (first: in the world, under the HUD, each in a draw of its own)
  if (cornerShown_) map_->draw(width, height, 8 * s, 56 * s, mapSize, view_.x, view_.z, view_.yaw);
  text_->begin(width, height);
  if (cornerShown_ && map_->ready()) {
    drawWay(view_.x, view_.z, 400, width - 8 * s - mapSize, 56 * s, mapSize, mapSize, true);
    drawMarks(view_.x, view_.z, 400, width - 8 * s - mapSize, 56 * s, mapSize, mapSize, true, false);
  }
  // the bar across the top, as the web game's: Health and Sanity as bars, Police as rings, cash, and what's in your hand
  {
    const float fs = 15 * s, bh = 26 * s, bw = 70 * s, gap = 16 * s;
    auto label = [&](const std::string& t) { return text_->width(t, fs); };
    // whole pounds as they are, pence when there are any (as the web game's)
    char cashText[32];
    const long long pence = std::llround(h.cash * 100.0);
    if (pence % 100 == 0) std::snprintf(cashText, sizeof cashText, "%lld", pence / 100);
    else std::snprintf(cashText, sizeof cashText, "%.2f", pence / 100.0);
    const std::string police = "Police", money = std::string("£") + cashText;
    const float ringW = h.maxWanted * 12 * s;
    const float total = label("Health") + 6 * s + bw + gap + label("Sanity") + 6 * s + bw + gap + label(police) + 6 * s + ringW + gap + label(money) + gap + label(h.weapon);
    float bx = (width - total) / 2 - 8 * s;
    const float by = 8 * s;
    text_->rect(bx, by, total + 16 * s, bh, glm::vec3(0.12f, 0.13f, 0.14f), 0.8f);
    bx += 8 * s;
    const float ty = by + bh / 2 + fs * 0.35f;
    auto bar = [&](const std::string& name, float v) {
      text_->write(name, bx, ty, fs, glm::vec3(1));
      bx += label(name) + 6 * s;
      text_->rect(bx, by + 8 * s, bw, bh - 16 * s, glm::vec3(0.25f), 1);
      text_->rect(bx, by + 8 * s, bw * std::clamp(v / 100.0f, 0.0f, 1.0f), bh - 16 * s, glm::vec3(1), 1);
      bx += bw + gap;
    };
    bar("Health", h.health);
    bar("Sanity", h.sanity);
    text_->write(police, bx, ty, fs, glm::vec3(1));
    bx += label(police) + 6 * s;
    for (int k = 0; k < h.maxWanted; k++) {
      const float cx = bx + k * 12 * s + 5 * s, cy = by + bh / 2;
      const glm::vec3 c = k < h.wanted ? glm::vec3(0.9f, 0.2f, 0.2f) : glm::vec3(1);
      text_->rect(cx - 4 * s, cy - 4 * s, 8 * s, 8 * s, c, k < h.wanted ? 1.0f : 0.0f);
      // a ring: four thin sides
      text_->rect(cx - 4 * s, cy - 4 * s, 8 * s, 1.2f * s, c);
      text_->rect(cx - 4 * s, cy + 2.8f * s, 8 * s, 1.2f * s, c);
      text_->rect(cx - 4 * s, cy - 4 * s, 1.2f * s, 8 * s, c);
      text_->rect(cx + 2.8f * s, cy - 4 * s, 1.2f * s, 8 * s, c);
    }
    bx += ringW + gap;
    text_->write(money, bx, ty, fs, glm::vec3(1));
    bx += label(money) + gap;
    text_->write(h.weapon, bx, ty, fs, glm::vec3(1));
  }
  if (!h.speed.empty() && !bigOpen_ && !menu_.open) {
    const float k = std::min(s,width / 342.f), x = width*0.5f, y = height-78*k;
    text_->rect(x-165*k,y-51*k,330*k,102*k,glm::vec3(0.04f,0.07f,0.11f),0.86f);
    const float c = std::cos(h.roll), r = std::sin(h.roll), horizon = std::clamp(h.pitch*77,-42.f,42.f);
    auto stripe = [&](float offset, float half, float weight, glm::vec3 colour) {
      const float cx = x + offset*r*k, cy = y + offset*c*k;
      text_->line(cx-half*c*k,cy+half*r*k,cx+half*c*k,cy-half*r*k,weight*k,colour);
    };
    for (int i=-41; i<=41; i+=2) {
      const float half = std::sqrt(float(42*42-i*i));
      stripe(float(i),half,2.1f,i<horizon ? glm::vec3(.22f,.46f,.67f) : glm::vec3(.53f,.33f,.18f));
    }
    for (int i=-2; i<=2; ++i) {
      const float offset = horizon + i*13.44f;
      if (std::abs(offset) < 42) stripe(offset,std::min(i ? 10.f : 42.f,std::sqrt(42*42-offset*offset)),1.6f,glm::vec3(1));
    }
    const glm::vec3 gold(1,.83f,.3f);
    for (int side : {-1,1}) text_->line(x+side*6*k,y,x+side*26*k,y,3*k,gold);
    text_->rect(x-2*k,y-2*k,4*k,4*k,gold);
    text_->write(h.speed,x-104*k,y-16*k,13*k,glm::vec3(1),.5f);
    text_->write(h.altitude,x+104*k,y-16*k,13*k,glm::vec3(1),.5f);
    text_->write(h.heading,x-104*k,y+6*k,13*k,glm::vec3(1),.5f);
    text_->write(h.climb,x+104*k,y+6*k,13*k,glm::vec3(1),.5f);
    text_->write(h.flightGear,x-104*k,y+30*k,12*k,glm::vec3(1),.5f);
    text_->write(h.flightStatus,x+104*k,y+30*k,12*k,h.flightAlert ? glm::vec3(1,.53f,.39f) : glm::vec3(.55f,.87f,.76f),.5f);
  }
  // aiming a rifle: the scope's dark ring closes in (row by row, outside a circle), with its cross
  if (view_.scope > 0.01f) {
    const float r0 = height * 0.32f, r1 = height * 0.48f, cx = width / 2.0f, cy = height / 2.0f;
    for (int y = 0; y < height; y += 4) {
      const float dy = std::fabs(y + 2 - cy);
      const float half = dy < r0 ? std::sqrt(r0 * r0 - dy * dy) : 0;
      const float a = view_.scope * std::min(0.92f, 0.55f + 0.37f * std::max(0.0f, (dy - r0) / (r1 - r0)));
      text_->rect(0, float(y), cx - half, 4, glm::vec3(0), dy < r0 ? view_.scope * 0.55f : a);
      text_->rect(cx + half, float(y), width - cx - half, 4, glm::vec3(0), dy < r0 ? view_.scope * 0.55f : a);
    }
    if (view_.scope > 0.5f) {
      text_->rect(cx - r0, cy - 0.5f, 2 * r0, 1, glm::vec3(0), 0.8f);
      text_->rect(cx - 0.5f, cy - r0, 1, 2 * r0, glm::vec3(0), 0.8f);
    }
  }
  // the weapon wheel: a slot round the middle each, the one pointed at lit gold, what's in hand in the middle
  if (!view_.wheel.empty()) {
    const float R = 150 * s, bw = 150 * s, bh = 62 * s, cx = width / 2.0f, cy = height / 2.0f;
    const int n = int(view_.wheel.size());
    for (int i = 0; i < n; i++) {
      const auto& sl = view_.wheel[size_t(i)];
      const float a = -1.5708f + i * 6.2832f / n;
      const float bx = cx + std::cos(a) * R - bw / 2, by = cy + std::sin(a) * R - bh / 2;
      const bool on = i == view_.wheelHover && !sl.empty;
      text_->rect(bx, by, bw, bh, on ? glm::vec3(0.9f, 0.75f, 0.27f) : glm::vec3(0.08f, 0.09f, 0.11f), sl.empty ? 0.45f : 0.85f);
      const glm::vec3 ink = sl.empty ? glm::vec3(0.6f) : on ? glm::vec3(0.07f) : glm::vec3(1);
      text_->write(std::to_string(i + 1) + " " + sl.label, bx + bw / 2, by + 20 * s, 13 * s, ink, 0.5f);
      text_->write(sl.weapon, bx + bw / 2, by + 40 * s, 15 * s, ink, 0.5f);
      if (!sl.more.empty()) text_->write(sl.more, bx + bw / 2, by + 56 * s, 11 * s, ink, 0.5f);
    }
    text_->rect(cx - 60 * s, cy - 18 * s, 120 * s, 36 * s, glm::vec3(0.04f), 0.85f);
    text_->write(view_.wheelCurrent, cx, cy + 5 * s, 13 * s, glm::vec3(1), 0.5f);
  }
  if (!chatDraft.empty()) {
    text_->rect(0, height - 84*s, float(width), 84*s, glm::vec3(0.05f), 0.92f);
    text_->write("Local chat    /help for commands    Esc to close", 20*s, height - 54*s, 15*s, glm::vec3(0.75f));
    text_->write(chatDraft, 20*s, height - 20*s, 21*s);
  }
  // the console's answer, top left under the HUD, as the web game's console lines (! in red: it went wrong)
  if (consoleFor_ > 0 && !consoleOut_.empty()) {
    std::vector<std::string> lines;
    std::string cur;
    for (char c : consoleOut_) {
      if (c == '\n') {
        lines.push_back(cur);
        cur.clear();
      } else
        cur += c;
    }
    lines.push_back(cur);
    if (lines.size() > 22) lines.resize(22);
    const float fs = 13 * s, line = 17 * s;
    float w = 0;
    for (const auto& l : lines) w = std::max(w, text_->width(l, fs));
    w = std::min(w + 24 * s, width * 0.7f);
    const float a = std::min(1.0f, consoleFor_);
    text_->rect(12 * s, 52 * s, w, 12 * s + line * float(lines.size()), glm::vec3(0.03f, 0.05f, 0.07f), 0.85f * a);
    for (size_t k = 0; k < lines.size(); k++) {
      const bool err = !lines[k].empty() && lines[k][0] == '!';
      const glm::vec3 c = k == 0 ? rgb(0x7fd4ff) : err ? rgb(0xff6b4a) : glm::vec3(1);
      text_->write(lines[k], 24 * s, 52 * s + 6 * s + fs + line * float(k), fs, c);
    }
  }
  // a panel of text (the timetable), bottom centre, as the web game's dialogue box
  if (!view_.panel.empty()) {
    std::vector<std::string> lines;
    std::string cur;
    for (char c : view_.panel) {
      if (c == '\n') {
        lines.push_back(cur);
        cur.clear();
      } else
        cur += c;
    }
    lines.push_back(cur);
    const float fs = 16 * s, line = 22 * s;
    float w = 0;
    for (const auto& l : lines) w = std::max(w, text_->width(l, fs));
    w = std::min(w + 32 * s, width * 0.94f);
    const float h = 24 * s + line * float(lines.size());
    const float bx = (width - w) / 2, by = height - h - 60 * s;
    text_->rect(bx, by, w, h, glm::vec3(0.06f, 0.07f, 0.08f), 0.88f);
    for (size_t k = 0; k < lines.size(); k++) text_->write(lines[k], bx + 16 * s, by + 12 * s + fs + line * float(k), fs, glm::vec3(1));
  }
  // someone talking to you: their words, then your choices (the highlighted one lit), bottom centre
  if (view_.talkPick >= 0) {
    const float fs = 17 * s, line = 24 * s, w = std::min(760 * s, width * 0.9f);
    const float h = 20 * s + line * float(2 + view_.talkChoices.size());
    const float bx = (width - w) / 2, by = height - h - 60 * s;
    text_->rect(bx, by, w, h, glm::vec3(0.06f, 0.07f, 0.08f), 0.85f);
    float ty = by + 14 * s + fs;
    text_->write("\"" + view_.talkSay + "\"", bx + 16 * s, ty, fs, glm::vec3(1));
    ty += line * 1.5f;
    for (size_t k = 0; k < view_.talkChoices.size(); k++) {
      const bool on = int(k) == view_.talkPick;
      if (on) text_->rect(bx + 10 * s, ty - fs, w - 20 * s, line, glm::vec3(1), 0.12f);
      text_->write(std::to_string(k + 1) + ". " + view_.talkChoices[k], bx + 22 * s, ty, fs, on ? glm::vec3(1) : glm::vec3(0.8f));
      ty += line;
    }
  }
  // gone down: the screen greys, the word, and what did it
  if (!h.word.empty()) {
    text_->rect(0, 0, float(width), float(height), glm::vec3(0.15f), 0.55f);
    text_->write(h.word, width / 2.0f, height * 0.45f, 64 * s, glm::vec3(0.85f, 0.1f, 0.12f), 0.5f);
    text_->write(h.cause, width / 2.0f, height * 0.45f + 44 * s, 22 * s, glm::vec3(1), 0.5f);
  }
  const float x = width - 14 * s;
  float y = (map_->ready() ? 56 * s + mapSize + 24 * s : 40 * s);
  const std::string lines[] = {view_.place, h.waypoint, view_.vehicle, sky_.date, sky_.time + " · " + sky_.weather, sky_.moon, view_.drink};
  for (const auto& line : lines) {
    if (line.empty()) continue;
    text_->write(line, x, y, 22 * s, glm::vec3(1), 1);
    y += 28 * s;
  }
  // driving: the speed, bottom right; and what you can do here, bottom centre
  if (view_.driving) text_->write(std::to_string(int(std::round(view_.mph))) + " mph", x, height - 30 * s, 28 * s, glm::vec3(1), 1);
  // in a vehicle, the nitrous bar over the speed: blue, glowing orange while it burns (as the web game's)
  if (view_.nitroTank >= 0) {
    const float bw = 170 * s, bh = 9 * s, bx = x - bw, by = height - 66 * s;
    const glm::vec3 fill = view_.nitroOn ? glm::vec3(1.0f, 0.55f, 0.1f) : glm::vec3(0.35f, 0.7f, 1.0f);
    text_->write("NITROUS", x, by - 6 * s, 14 * s, view_.nitroOn ? fill : glm::vec3(0.85f), 1);
    text_->rect(bx - 2 * s, by - 2 * s, bw + 4 * s, bh + 4 * s, glm::vec3(0.05f), 0.7f);
    text_->rect(bx, by, bw * std::clamp(view_.nitroTank, 0.0f, 1.0f), bh, fill, 1);
  }
  if (!view_.hint.empty()) text_->write(view_.hint, width / 2.0f, height - 30 * s, 20 * s, glm::vec3(1), 0.5f);
  text_->end();
}

void App::drawMenu(int width, int height) {
  // as the web game's menu (src/ui/menu.ts): the game darkened behind a card; a title with a red
  // rule under it; buttons in one or two columns, the highlighted one lit with a red edge; Done last
  const float s = height / 720.0f * uiScale_;
  const glm::vec3 white(0.93f, 0.95f, 0.96f), red(0.784f, 0.063f, 0.18f), muted(0.62f, 0.69f, 0.74f);
  text_->begin(width, height);
  if (!menu_.portrait) text_->rect(0, 0, float(width), float(height), glm::vec3(0.02f, 0.03f, 0.04f), 0.7f);
  const float cw = menu_.portrait ? std::min(454 * s, width * 0.46f) : std::min(720 * s, width * 0.94f);
  const float x0 = menu_.portrait ? width * 0.96f - cw : (width - cw) / 2, pad = 26 * s;
  const float bh = 44 * s, gap = 6 * s;
  // lay the items out first, to size the card
  struct Box { float x, y, w, h; const MenuView::Item* item; std::string line{}; };
  std::vector<Box> boxes;
  menuHits_.clear();
  // each button's place among the buttons (the notes between them aren't buttons): what "focus:N" names
  std::vector<std::pair<const MenuView::Item*, int>> places;
  {
    int n = 0;
    for (const auto& it : menu_.items)
      if (it.kind != "note") places.push_back({&it, n++});
  }
  auto placeOf = [&places](const MenuView::Item* it) {
    for (const auto& p : places)
      if (p.first == it) return p.second;
    return -1;
  };
  const float inner = cw - pad * 2, colW = menu_.grid ? (inner - 12 * s) / 2 : std::min(inner, 360 * s);
  const float colX = menu_.grid ? x0 + pad : x0 + (cw - colW) / 2;
  float y = 0;
  int col = 0;
  const MenuView::Item* done = nullptr;
  for (const auto& it : menu_.items) {
    if (it.done) {
      done = &it;
      continue;
    }
    const bool full = !menu_.grid || it.wide || it.kind == "note";
    if (full && col == 1) {
      y += bh + gap;
      col = 0;
    }
    if (it.kind == "note") {
      const float w = menu_.grid ? inner : colW;
      std::istringstream paragraphs(it.text);
      std::string paragraph;
      while (std::getline(paragraphs, paragraph)) {
        std::istringstream words(paragraph);
        std::string word, line;
        auto emit = [&] {
          boxes.push_back({colX, y, w, 20 * s, &it, line});
          y += 20 * s;
          line.clear();
        };
        while (words >> word) {
          if (!line.empty() && text_->width(line + " " + word, 13 * s) > w - 4 * s) emit();
          if (!line.empty()) line += " ";
          line += word;
        }
        emit();
      }
      y += gap;
      continue;
    }
    const float h = bh;
    if (full) {
      boxes.push_back({menu_.grid ? colX : colX, y, menu_.grid ? inner : colW, h, &it});
      y += h + gap;
    } else {
      boxes.push_back({colX + col * (colW + 12 * s), y, colW, h, &it});
      if (col == 1) y += h + gap;
      col ^= 1;
    }
  }
  if (col == 1) y += bh + gap;
  const float titleH = (menu_.h1 ? 30 : 21) * s + 26 * s;
  // taller than the screen: the card fills it and the items scroll, keeping the highlighted one in view
  const float fullH = pad + titleH + y + (done ? bh + 14 * s : 0) + pad * 0.8f;
  const float cardH = std::min(fullH, height - 20 * s);
  const float y0 = std::max(10 * s, (height - cardH) / 2);
  const float view = cardH - (fullH - y);  // the room the items have
  if (scrollPage_ != menu_.title) {
    scrollPage_ = menu_.title;
    menuScroll_ = 0;
    menuColumn_ = 0;
    revealFocus_ = true;
  }
  // Build vertical neighbours from the actual rows, including off-screen
  // controls. Keep the preferred column through full-width rows.
  std::vector<std::pair<int, int>> rows;
  int selected = -1;
  float lastY = -1;
  const float limit = std::max(0.f, y - view);
  menuLimit_ = limit;
  float scroll = std::clamp(menuScroll_ * s, 0.f, limit);
  for (const Box& b : boxes) {
    if (b.item->kind == "note") continue;
    const int id = placeOf(b.item);
    if (lastY != b.y) rows.emplace_back(id, id);
    else rows.back().second = id;
    lastY = b.y;
    if (!b.item->focused) continue;
    selected = int(rows.size()) - 1;
    if (menu_.grid && !b.item->wide) menuColumn_ = b.x > colX ? 1 : 0;
    if (revealFocus_) {
      if (b.y < scroll) scroll = b.y;
      if (b.y + b.h > scroll + view) scroll = b.y + b.h + gap - view;
    }
  }
  if (done) {
    if (done->focused) selected = int(rows.size());
    rows.emplace_back(placeOf(done), placeOf(done));
  }
  focusAbove_ = focusBelow_ = -1;
  if (selected >= 0 && rows.size() > 1) {
    auto neighbour = [&](int dir) {
      const auto& row = rows[(selected + dir + int(rows.size())) % int(rows.size())];
      return menuColumn_ ? row.second : row.first;
    };
    focusAbove_ = neighbour(-1);
    focusBelow_ = neighbour(1);
  }
  revealFocus_ = false;
  scroll = std::clamp(scroll, 0.f, limit);
  menuScroll_ = scroll / s;
  text_->rect(x0, y0, cw, cardH, glm::vec3(0.055f, 0.07f, 0.086f), 0.9f);
  const float ts = (menu_.h1 ? 30 : 21) * s;
  text_->write(menu_.title, x0 + pad, y0 + pad + ts * 0.8f, ts, white);
  text_->rect(x0 + pad, y0 + pad + ts + 8 * s, 56 * s, 3 * s, red);
  const float top = y0 + pad + titleH;
  if (limit > 0) {
    const float thumb = std::max(18 * s, view * view / y);
    const float track = x0 + cw - 14 * s;
    text_->rect(track, top, 4 * s, view, muted, 0.22f);
    text_->rect(track, top + (view - thumb) * scroll / limit, 4 * s, thumb, white, 0.75f);
  }
  text_->end();
  text_->begin(width, height);
  glEnable(GL_SCISSOR_TEST);
  glScissor(0, int(std::round(height - top - view)), width, int(std::round(view)));
  auto button = [&](const Box& b) {
    const auto& it = *b.item;
    const float by = top + b.y - scroll;
    if (by + b.h <= top || by >= top + view) return;  // scrolled out of the card
    if (it.kind == "note") {
      text_->write(b.line, b.x + 2 * s, by + 15 * s, 13 * s, muted);
      return;
    }
    text_->rect(b.x, by, b.w, b.h, glm::vec3(1), it.focused ? 0.11f : 0.045f);
    if (it.focused) text_->rect(b.x, by + 8 * s, 3 * s, b.h - 16 * s, red);
    const float shift = it.focused ? 3 * s : 0;
    const float font = 15 * s * std::min(1.f, (b.w - 32 * s - shift) / std::max(1.f, text_->width(it.text, 15 * s)));
    text_->write(it.text, b.x + 16 * s + shift, by + b.h / 2 + font / 3 - (it.at >= 0 ? 4 * s : 0), font, white);
    const float hitTop = std::max(top, by);
    menuHits_.push_back({b.x, hitTop, b.w, std::min(top + view, by + b.h) - hitTop, placeOf(&it), it.at >= 0, b.x + 14 * s, b.w - 28 * s});
    if (it.at >= 0) {
      const float tx = b.x + 14 * s, tw = b.w - 28 * s;
      text_->rect(tx, by + b.h - 9 * s, tw * it.at, 3 * s, red);
      text_->rect(tx + tw * it.at - 5 * s, by + b.h - 13 * s, 11 * s, 11 * s, glm::vec3(1));
    }
  };
  for (const Box& b : boxes) button(b);
  text_->end();
  glDisable(GL_SCISSOR_TEST);
  text_->begin(width, height);
  if (done) {
    const float by = top + std::min(y, view) + 8 * s;
    text_->rect(x0 + pad, by, inner, bh, red, done->focused ? 0.38f : 0.22f);
    menuHits_.push_back({x0 + pad, by, inner, bh, placeOf(done), false, 0, 0});
    text_->write(done->text, x0 + cw / 2, by + bh / 2 + 5 * s, 15 * s, white, 0.5f);
  }
  text_->end();
}

void App::drawMark(const std::string& shape, float x, float y, float r, glm::vec3 c) {
  // the web game's symbols (drawSymbol, minimap.ts), each with a dark edge
  const glm::vec3 dark(0.07f);
  const float o = std::max(1.0f, r * 0.22f);
  // a square on its corner is a short line as wide as it's long
  const auto diamond = [&](float s, glm::vec3 col) { text_->line(x - s / 2, y - s / 2, x + s / 2, y + s / 2, s * 1.4142f, col); };
  if (shape == "square") {
    text_->rect(x - r - o, y - r - o, 2 * (r + o), 2 * (r + o), dark, 0.75f);
    text_->rect(x - r, y - r, 2 * r, 2 * r, c);
  } else if (shape == "diamond") {
    diamond(r * 1.4f + o * 1.4f, dark);
    diamond(r * 1.4f, c);
  } else if (shape == "plane") {
    for (int pass = 0; pass < 2; pass++) {
      const float e = pass ? 0 : o;
      const glm::vec3 col = pass ? c : dark;
      text_->rect(x - r * 1.6f - e, y - r * 0.28f - e, r * 3.2f + 2 * e, r * 0.56f + 2 * e, col);  // the wings
      text_->rect(x - r * 0.28f - e, y - r * 1.4f - e, r * 0.56f + 2 * e, r * 2.8f + 2 * e, col);  // the fuselage
      text_->rect(x - r * 0.8f - e, y + r - e, r * 1.6f + 2 * e, r * 0.4f + 2 * e, col);           // the tail
    }
  } else if (shape == "pint") {
    const float w = r * 1.05f;
    text_->rect(x - w - o, y - r * 1.5f - o, 2 * (w + o), r * 2.9f + 2 * o, dark, 0.85f);
    text_->rect(x - w, y - r * 1.5f, 2 * w, r * 2.9f, rgb(0xe0a020));
    text_->rect(x - w, y - r * 1.5f, 2 * w, r * 0.7f, rgb(0xfff8e0));  // its head
  } else if (shape == "pig") {
    // a police officer: a pink face with a snout, under a blue hat
    text_->disc(x, y + r * 0.2f, r * 1.2f + o, dark);
    text_->disc(x, y + r * 0.2f, r * 1.2f, rgb(0xf2a5b8));
    text_->disc(x, y + r * 0.6f, r * 0.5f, rgb(0xe07a96));
    text_->rect(x - r * 1.25f, y - r * 0.65f, r * 2.5f, r * 0.4f, rgb(0x1c3fb0));
    text_->rect(x - r * 0.8f, y - r * 1.4f, r * 1.6f, r * 0.8f, rgb(0x1c3fb0));
  } else if (shape == "weapon") {
    text_->disc(x, y, r * 1.5f, dark);
    text_->disc(x, y, r * 0.95f, c);
  } else if (shape == "bike") {
    for (int side = -1; side <= 1; side += 2) {
      text_->disc(x + float(side) * r * 0.85f, y + r * 0.3f, r * 0.7f, dark);
      text_->disc(x + float(side) * r * 0.85f, y + r * 0.3f, r * 0.45f, c);
    }
    text_->line(x - r * 0.85f, y + r * 0.3f, x, y - r * 0.5f, std::max(1.0f, r * 0.35f), c);
    text_->line(x, y - r * 0.5f, x + r * 0.85f, y + r * 0.3f, std::max(1.0f, r * 0.35f), c);
  } else {
    text_->disc(x, y, r + o, dark, 0.85f);
    text_->disc(x, y, r, c);
  }
}

void App::drawMarks(float cx, float cz, float range, float x0, float y0, float w, float h, bool round, bool labels) {
  // the web game's markers: each a little shape in its colour, named on the large map
  // sized as the web game's (its markers are drawn in CSS pixels on a 220 px corner map): by the screen's height
  const float s = std::max(0.5f, float(screenH_) / 720.0f) * uiScale_ * (round ? 0.75f : 1.0f);
  const float scale = w / range;
  for (const auto& m : marks_) {
    const float px = x0 + w / 2 + (m.x - cx) * scale, py = y0 + h / 2 + (m.z - cz) * scale;
    if (m.shape == "search") {
      const float radius = m.size * scale;
      auto inside = [&](float x, float y) {
        return round ? std::hypot(x-x0-w/2, y-y0-h/2) <= w/2-2 :
          x >= x0 && x <= x0+w && y >= y0 && y <= y0+h;
      };
      for (int i=0; i<48; ++i) {
        const float a = i * 6.2831853f/48, b = a + 0.085f;
        const float ax=px+radius*std::cos(a), ay=py+radius*std::sin(a);
        const float bx=px+radius*std::cos(b), by=py+radius*std::sin(b);
        if (inside(ax,ay) && inside(bx,by)) text_->line(ax,ay,bx,by,std::max(1.f,2*s),rgb(m.colour));
      }
      continue;
    }
    if (round) {
      if (std::hypot(px - (x0 + w / 2), py - (y0 + h / 2)) > w / 2 - 2) continue;
    } else if (px < x0 || py < y0 || px > x0 + w || py > y0 + h) continue;
    // (zoomed right out on the large map, the small things would bury the towns: only the big symbols, as the
    // web game's)
    if (!round && range > 3000 && m.size < 3.5f && m.shape != "plane") continue;
    const glm::vec3 c = rgb(m.colour);
    const float r = std::max(1.2f, m.size * s * 0.8f);
    if (m.size > 0.5f && m.shape == "footprint") {
      // Dewi: a big bare footprint, as the web game's (a sole, and four toes along its top), each piece
      // outlined in black (not on a square: the toes are lost on one)
      const float f = std::max(6.0f, r * 1.8f); // (larger than the rest: the toes need room to show)
      const float t = std::max(2.0f, f * 0.26f);
      for (int pass = 0; pass < 2; pass++) {
        const float o = pass == 0 ? 1.0f : 0.0f;
        const glm::vec3 col = pass == 0 ? glm::vec3(0) : c;
        text_->rect(px - f * 0.5f - o, py - f * 0.25f - o, f + 2 * o, f * 1.15f + 2 * o, col); // the sole
        for (int k = 0; k < 3; k++) // the toes, a row above it with gaps between, the middle one higher
          text_->rect(px - f * 0.5f + k * (f - t) * 0.5f - o, py - f * 0.25f - t - 3 - (k == 1 ? t * 0.5f : 0.0f) - o, t + 2 * o, t + 2 * o, col);
      }
    } else if (m.size > 0.5f) {
      drawMark(m.shape, px, py, r, c);
    }
    if (labels && !m.label.empty() && round) writeOutlined(m.label, px + r + 3, py + 4, 12 * s, glm::vec3(1), 0);
  }
}

void App::writeOutlined(const std::string& text, float x, float y, float size, glm::vec3 colour, float align) {
  const float o = std::max(1.0f, size * 0.09f);
  for (int dx = -1; dx <= 1; dx++)
    for (int dy = -1; dy <= 1; dy++)
      if (dx || dy) text_->write(text, x + dx * o, y + dy * o, size, glm::vec3(0), align, 0.85f);
  text_->write(text, x, y, size, colour, align);
}

bool App::roomFor(const glm::vec4& b) {
  for (const auto& t : taken_)
    if (b.x < t.z && b.z > t.x && b.y < t.w && b.w > t.y) return false;
  taken_.push_back(b);
  return true;
}

void App::drawPlaceNames(float cx, float cz, float range, float x0, float y0, float w, float h) {
  const float s = std::max(0.5f, float(screenH_) / 720.0f) * uiScale_, scale = w / range;
  taken_.clear();
  const float ax = x0 + w / 2 + (view_.x - cx) * scale, ay = y0 + h / 2 + (view_.z - cz) * scale;
  roomFor(glm::vec4(ax - 9 * s, ay - 10 * s, ax + 9 * s, ay + 10 * s));  // (your arrow kept clear)
  // the towns first, then the villages, then (closer in) the rest: the bigger win any argument over space. As the
  // web game's (src/world/districts.ts placeRank, placeReach, placeStyle): the land's own names (peaks, lakes,
  // rivers, woods) among the hamlets and localities, the farms closest in
  auto rank = [](const MapPlace& p) {
    const std::string& k = p.kind;
    if (k == "town" || k == "city") return 0;
    if (k == "village" || k == "aerodrome") return 1;
    if (k == "hamlet" || k == "peak" || k == "water" || k == "island" || k == "bay") return 2;
    if (k == "farm" || k == "isolated_dwelling") return 4;
    return 3;
  };
  auto reach = [](int k) { return k <= 1 ? 1e30f : k == 2 ? 8000.0f : k == 3 ? 4000.0f : 1500.0f; };
  auto colour = [](const MapPlace& p) {
    const std::string& k = p.kind;
    if (k == "town" || k == "city") return rgb(0xfff4c8);
    if (k == "peak") return rgb(0xf0d9a8);
    if (k == "water" || k == "river" || k == "bay") return rgb(0xa8d4ff);
    if (k == "wood") return rgb(0xbfe3a4);
    return rgb(0xf2f2f2);
  };
  std::vector<const MapPlace*> order;
  for (const auto& p : places_) order.push_back(&p);
  std::stable_sort(order.begin(), order.end(), [&](const MapPlace* a, const MapPlace* b) { return rank(*a) < rank(*b); });
  for (const MapPlace* p : order) {
    const int k = rank(*p);
    if (range > reach(k)) continue;
    const float px = x0 + w / 2 + (p->x - cx) * scale, py = y0 + h / 2 + (p->z - cz) * scale;
    const float size = (k == 0 ? 19 : k == 1 ? 16 : k == 4 ? 11 : 13) * s;
    const std::string label = (p->kind == "peak" ? std::string("\u25B2 ") : std::string()) + p->name;
    const float tw = text_->width(label, size);
    // over its spot, else (a town or village, on your arrow or a bigger name) just under it, then clear of your
    // arrow's box below (standing on the place itself: the airfield, a village's middle)
    for (const float y : {py, py + size + 6 * s, py + size + 14 * s}) {
      if (y - size < y0 || y + 4 > y0 + h || px - tw / 2 < x0 || px + tw / 2 > x0 + w) continue;
      if (!roomFor(glm::vec4(px - tw / 2 - 2, y - size, px + tw / 2 + 2, y + 4))) {
        if (k >= 2) break;
        continue;
      }
      writeOutlined(label, px, y, size, colour(*p), 0.5f);
      break;
    }
  }
}

void App::driftCrossing(Script::Crossing& c, float dt, float width) {
  // (the clouds' own speeds, from their sizes: src/region/crossing.ts cloudsAt)
  c.since += dt;
  for (size_t i = 0; i + 3 < c.clouds.size(); i += 4) {
    const float r = c.clouds[i + 2], span = width + 2 * r;
    float x = std::fmod(c.clouds[i] + r - c.dir * (80 + (r - 30) / 90 * 380) * dt, span);
    if (x < 0) x += span;
    c.clouds[i] = x - r;
  }
}

void App::drawCrossing(Text& text, const Script::Crossing& crossing, int width, int height, float uiScale) {
  // as the web game's (src/ui/crossingScene.ts): the game fading to black, then dusk over the clouds, your aircraft
  // heading the way you're going, the destination named
  const float w = float(width), h = float(height), s = std::max(1.0f, h / 720.0f) * uiScale;
  text.begin(width, height);
  text.rect(0, 0, w, h, glm::vec3(0), crossing.black);
  const float a = crossing.scene;
  if (a > 0) {
    // the sky, in bands from deep blue overhead to a warm glow low down
    // (the overlay's colours as the web canvas's, sRGB as they are: rgb() is the 3D shading's, made linear)
    auto srgb = [](uint32_t c) { return glm::vec3((c >> 16) & 255, (c >> 8) & 255, c & 255) / 255.0f; };
    const glm::vec3 stops[4] = {srgb(0x0b1530), srgb(0x3a3f6b), srgb(0xd9824a), srgb(0xf3c27a)};
    const float at[4] = {0, 0.55f, 0.75f, 1};
    const int bands = 48;
    for (int b = 0; b < bands; b++) {
      const float f = (b + 0.5f) / bands;
      int k = 0;
      while (k < 2 && f > at[k + 1]) k++;
      const glm::vec3 c = glm::mix(stops[k], stops[k + 1], (f - at[k]) / (at[k + 1] - at[k]));
      text.rect(0, h * b / bands, w, h / bands + 1, c, a);
    }
    // the clouds: each an ellipse as layered panels
    const float t = crossing.since;
    for (size_t i = 0; i + 3 < crossing.clouds.size(); i += 4) {
      const float cx = crossing.clouds[i], cy = crossing.clouds[i + 1] * h, r = crossing.clouds[i + 2], shade = crossing.clouds[i + 3];
      const glm::vec3 c = glm::vec3(235, 225, 230) / 255.0f * shade;
      // (an ellipse 1.6r by 0.45r, as slices across it)
      const int slices = 7;
      for (int k = 0; k < slices; k++) {
        const float v0 = -1 + 2.0f * k / slices, v1 = -1 + 2.0f * (k + 1) / slices, v = (v0 + v1) / 2;
        const float rw = 1.6f * r * std::sqrt(std::max(0.0f, 1 - v * v));
        text.rect(cx - rw, cy + v0 * 0.45f * r, 2 * rw, (v1 - v0) * 0.45f * r + 1, c, a * 0.85f);
      }
    }
    // your aircraft, small, rocking gently, nose the way you're going
    const float d = crossing.dir < 0 ? -1.0f : 1.0f;
    const float px = w / 2, py = h * 0.42f + std::sin(t * 1.3f) * 6 * s;
    const glm::vec3 dark = srgb(0x14161c);
    text.rect(px - 60 * s, py - 6 * s, 120 * s, 12 * s, dark, a);                                  // fuselage
    text.rect(px + d * -7 * s - 5 * s, py - 40 * s, 10 * s, 80 * s, dark, a);                      // the wings
    text.line(px + d * 60 * s, py, px + d * 78 * s, py, 8 * s, dark, a);                           // the nose
    text.line(px - d * 54 * s, py - 4 * s, px - d * 72 * s, py - 28 * s, 8 * s, dark, a);          // the fin
    const float size = 28 * s;
    for (const auto& [ox, oy] : {std::pair{-1.f, 0.f}, {1.f, 0.f}, {0.f, -1.f}, {0.f, 1.f}}) text.write(crossing.text, px + ox * 2 * s, h * 0.2f + oy * 2 * s, size, glm::vec3(0), 0.5f, a);
    text.write(crossing.text, px, h * 0.2f, size, glm::vec3(1), 0.5f, a);
  }
  text.end();
}

void App::drawWay(float cx, float cz, float range, float x0, float y0, float w, float h, bool round) {
  if (!way_.set) return;
  const float s = std::max(0.5f, float(screenH_) / 720.0f) * uiScale_ * (round ? 0.75f : 1.0f), scale = w / range;
  const float mx = x0 + w / 2, my = y0 + h / 2, r = w / 2 - 6 * s;
  auto px = [&](float x) { return mx + (x - cx) * scale; };
  auto py = [&](float z) { return my + (z - cz) * scale; };
  auto inside = [&](float x, float y) { return round ? std::hypot(x - mx, y - my) <= r : x >= x0 && y >= y0 && x <= x0 + w && y <= y0 + h; };
  // the way there, as GTA's: a bright line along the roads (each piece drawn where both its ends are on the map)
  const glm::vec3 route = rgb(0xd04ce8);
  for (int pass = 0; pass < 2; pass++)
    for (size_t i = 2; i + 1 < way_.route.size(); i += 2) {
      const float ax = px(way_.route[i - 2]), ay = py(way_.route[i - 1]), bx = px(way_.route[i]), by = py(way_.route[i + 1]);
      if (!inside(ax, ay) || !inside(bx, by)) continue;
      if (pass == 0) text_->line(ax, ay, bx, by, 6 * s, glm::vec3(0), 0.55f);
      else text_->line(ax, ay, bx, by, 4 * s, route);
    }
  // the flag: where it is, or on the corner map's rim in its direction
  float fx = px(way_.x), fy = py(way_.z);
  if (round && std::hypot(fx - mx, fy - my) > r) {
    const float d = std::hypot(fx - mx, fy - my);
    fx = mx + (fx - mx) / d * r;
    fy = my + (fy - my) / d * r;
  } else if (!round && !inside(fx, fy)) return;
  text_->rect(fx - 1.5f * s, fy - 16 * s, 3 * s, 16 * s, glm::vec3(0));
  text_->rect(fx + 1.5f * s, fy - 16 * s, 10 * s, 7 * s, route);
  text_->rect(fx - 3 * s, fy - 3 * s, 6 * s, 6 * s, route);
}

void App::drawRoadLabels(float cx, float cz, float range, float x0, float y0, float w, float h) {
  const float s = std::max(0.5f, float(screenH_) / 720.0f) * uiScale_;
  const float nameSize = 13 * s, shieldSize = 12 * s;
  // (the shared placing works in the map's own pixels: a square `w` across, so the height's the same scale)
  const float letter = text_->width("abcdefghijklmnopqrstuvwxyz", nameSize) / 26;
  for (const auto& l : script_->mapRoadLabels(cx, cz, range, w, letter)) {
    const float lx = x0 + l.px, ly = y0 + h / 2 + (l.py - w / 2);
    if (!l.shield.empty()) {
      const float tw = text_->width(l.text, shieldSize) + 8 * s, th = shieldSize + 4 * s;
      if (lx - tw / 2 < x0 || ly - th / 2 < y0 || lx + tw / 2 > x0 + w || ly + th / 2 > y0 + h) continue;
      if (!roomFor(glm::vec4(lx - tw / 2, ly - th / 2, lx + tw / 2, ly + th / 2))) continue;
      const bool green = l.shield == "green";
      text_->rect(lx - tw / 2 - 1, ly - th / 2 - 1, tw + 2, th + 2, green ? rgb(0xf4f4f0) : rgb(0x222222));
      text_->rect(lx - tw / 2, ly - th / 2, tw, th, green ? rgb(0x1f6b3a) : rgb(0xf4f4f0));
      text_->write(l.text, lx, ly + shieldSize * 0.35f, shieldSize, green ? rgb(0xffd84a) : rgb(0x111111), 0.5f);
      continue;
    }
    const float tw = text_->width(l.text, nameSize), th = nameSize;
    const float c = std::fabs(std::cos(l.angle)), sn = std::fabs(std::sin(l.angle));
    const float bw = (tw * c + th * sn) / 2, bh = (tw * sn + th * c) / 2;
    if (lx - bw < x0 || ly - bh < y0 || lx + bw > x0 + w || ly + bh > y0 + h) continue;
    if (!roomFor(glm::vec4(lx - bw, ly - bh, lx + bw, ly + bh))) continue;
    const float o = std::max(1.0f, s);
    for (int dx = -1; dx <= 1; dx++)
      for (int dy = -1; dy <= 1; dy++)
        if (dx || dy) text_->write(l.text, lx + dx * o, ly + dy * o, nameSize, glm::vec3(0), 0.5f, 0.75f, l.angle);
    text_->write(l.text, lx, ly, nameSize, rgb(0xfffbe6), 0.5f, 1, l.angle);
  }
}

void App::drawMarkNames(float cx, float cz, float range, float x0, float y0, float w, float h) {
  if (range >= 6000) return;  // (zoomed right out: the symbols alone)
  const float s = std::max(0.5f, float(screenH_) / 720.0f) * uiScale_, scale = w / range;
  for (const auto& m : marks_) {
    if (m.label.empty() || m.size <= 0.5f) continue;
    const float px = x0 + w / 2 + (m.x - cx) * scale, py = y0 + h / 2 + (m.z - cz) * scale;
    const float r = std::max(1.2f, m.size * s * 0.8f), size = 12 * s, tw = text_->width(m.label, size);
    if (px + r + 3 + tw > x0 + w || py - size < y0 || py + 4 > y0 + h || px < x0) continue;
    if (!roomFor(glm::vec4(px + r + 2, py - size + 4, px + r + 5 + tw, py + 6))) continue;
    writeOutlined(m.label, px + r + 3, py + 4, size, glm::vec3(1), 0);
  }
}

bool App::mapSearch(const PadInput& pad, int width, int height) {
  const float scale = height / 720.f * uiScale_;
  const float x = (width - pad.pointerX) / scale, y = pad.pointerY / scale - 12;
  const bool click = pad.click && x >= 30 && x < 364 && y >= 0;
  if (pad.findPlace || (click && y < 32)) {
    searchActive_ = true;
    dragFromX_ = -1;
    return true;
  }
  if (!searchActive_) return false;
  auto close = [&]() {
    matches_.clear();
    mapQuery_.clear();
    selectedMatch_ = 0;
    searchActive_ = false;
  };
  if (pad.b) { close(); return true; }
  if (pad.eraseLetter || !pad.searchText.empty()) {
    if (pad.eraseLetter && !mapQuery_.empty()) {
      size_t i = mapQuery_.size() - 1;
      while (i && (mapQuery_[i] & 0xc0) == 0x80) --i;
      mapQuery_.resize(i);
    }
    if (mapQuery_.size() + pad.searchText.size() <= 64) mapQuery_ += pad.searchText;
    matches_.clear();
    selectedMatch_ = 0;
    // (as the web game's foldName: no case, no accents, every apostrophe a plain one)
    auto fold = [](const std::string& name) {
      static const std::string latin =  // U+00C0 to U+00FF
          "AAAAAA\1CEEEEIIII\1NOOOOO\1\1UUUUY\1\1aaaaaa\1ceeeeiiii\1nooooo\1\1uuuuy\1y";
      std::string out;
      for (size_t i = 0; i < name.size(); ++i) {
        const auto c = static_cast<unsigned char>(name[i]);
        const auto next = i + 1 < name.size() ? static_cast<unsigned char>(name[i + 1]) : 0;
        if (c == 0xc3 && next >= 0x80 && latin[next - 0x80] != '\1') { out += char(std::tolower(latin[next - 0x80])); ++i; }
        else if (c == 0xc5 && next >= 0xb4 && next <= 0xb8) { out += next < 0xb6 ? 'w' : 'y'; ++i; }  // ŵ ŷ
        else if (c == 0xe2 && next == 0x80 && i + 2 < name.size() && (name[i + 2] == '\x98' || name[i + 2] == '\x99')) { out += '\''; i += 2; }
        else out += char(c < 0x80 ? std::tolower(c) : c);
      }
      return out;
    };
    const auto query = fold(mapQuery_);
    if (!query.empty()) {
      struct Hit { int rank; float distance; const MapPlace* place; };
      std::vector<Hit> hits;
      for (const auto* list : {&places_, &streets_}) for (const auto& p : *list) {
        const auto name = fold(p.name);
        const auto pos = name.find(query);
        if (pos == std::string::npos) continue;
        const int rank = name == query ? 0 : pos == 0 ? 1 : name[pos-1] == ' ' ? 2 : 3;
        hits.push_back({rank, std::hypot(p.x-view_.x, p.z-view_.z), &p});
      }
      const size_t count = std::min<size_t>(8, hits.size());
      std::partial_sort(hits.begin(), hits.begin()+count, hits.end(), [](const Hit& a, const Hit& b) {
        return a.rank != b.rank ? a.rank < b.rank : a.distance < b.distance;
      });
      for (size_t i=0; i<count; ++i) matches_.push_back(*hits[i].place);
    }
  }
  const int count = int(matches_.size());
  if (count) selectedMatch_ = (selectedMatch_ + count + int(pad.down) - int(pad.up)) % count;
  if (click) selectedMatch_ = int((y-32)/30);
  if ((pad.a || click) && selectedMatch_ >= 0 && selectedMatch_ < count) {
    bigX_ = matches_[selectedMatch_].x;
    bigZ_ = matches_[selectedMatch_].z;
    bigPanned_ = true;
    bigRange_ = 450;
    close();
  } else if (pad.click) close();
  return true;
}

void App::drawBigMap(int width, int height) {
  // the large map, as the web game's: most of the screen, north up, with every marker and the places named
  const float s = height / 720.0f * uiScale_, pad = 30 * s;
  const float x0 = pad, y0 = pad + 24 * s, w = width - 2 * pad, h = height - 2 * pad - 24 * s;
  const float cx = bigPanned_ ? bigX_ : view_.x, cz = bigPanned_ ? bigZ_ : view_.z;
  bigMapWidth_ = w;
  bigMapX0_ = x0;
  bigMapY0_ = y0;
  bigMapHeight_ = h;
  text_->begin(width, height);
  text_->rect(0, 0, float(width), float(height), glm::vec3(0), 0.6f);
  text_->end();
  map_->drawRect(width, height, x0, y0, w, h, false, cx, cz, bigRange_, view_.x, view_.z, view_.yaw);
  text_->begin(width, height);
  // the symbols, then the places named over them, then the symbols' own names where there's room
  drawWay(cx, cz, bigRange_, x0, y0, w, h, false);
  drawMarks(cx, cz, bigRange_, x0, y0, w, h, false, false);
  drawPlaceNames(cx, cz, bigRange_, x0, y0, w, h);
  drawRoadLabels(cx, cz, bigRange_, x0, y0, w, h);
  drawMarkNames(cx, cz, bigRange_, x0, y0, w, h);
  if (bigPanned_) {
    text_->rect(x0 + w / 2 - 8 * s, y0 + h / 2 - 1, 16 * s, 2, glm::vec3(1));
    text_->rect(x0 + w / 2 - 1, y0 + h / 2 - 8 * s, 2, 16 * s, glm::vec3(1));
  }
  const float left = width - 364*s;
  text_->rect(left, 12*s, 334*s, 32*s, rgb(0x102421), .96f);
  auto label = [&](std::string title, float y, float room) {
    const float size = 15*s;
    text_->write(title, left+10*s, y*s, size * std::min(1.f,room*s/std::max(1.f,text_->width(title,size))), glm::vec3(1));
  };
  label(searchActive_ ? mapQuery_ + "|" : "Search places and streets  ( / )", 34, 312);
  if (searchActive_ && !mapQuery_.empty()) {
    for (int i=0; i<std::max(1,int(matches_.size())); ++i) {
      const float y = 44 + i*30;
      text_->rect(left,y*s,334*s,30*s,rgb(i==selectedMatch_ ? 0x356a58 : 0x102421),.96f);
      if (matches_.empty()) { label("No matches", y+20, 312); break; }
      const auto& p = matches_[i];
      label(p.name,y+20,231);
      char distance[32];
      std::snprintf(distance,sizeof(distance),"%.1f km",std::hypot(p.x-view_.x,p.z-view_.z)/1000.);
      text_->write(distance,left+324*s,(y+20)*s,13*s,rgb(0xcee2dc),1.f);
    }
  }
  // (along the foot of the screen, clear of the stats box and the HUD)
  // (the keys and mouse named when they were used last, as the web game's; the controller's buttons otherwise)
  writeOutlined(keyboard_ ? "Map · drag to move · scroll to zoom · double-click to go there · right-click or E: waypoint · Space: back to you · G: go to the middle · M: close"
                          : "Map · drag or left stick: move · LT/RT or D-pad: zoom · Y: waypoint · A: back to you · X: go there · B: close",
                width / 2.0f, height - 10 * s, 15 * s, glm::vec3(1), 0.5f);
  text_->end();
}

void App::drawBoards(int width, int height) {
  // the departure boards on the platforms, as the web game's (a navy board, the station in amber, the next
  // three departures, on time in green, late or replaced in red): 2.4 m by 1.2 m, standing where each is and
  // facing across the line (each face the right way round), in the web board's 512 x 256 units
  (void)width;
  (void)height;
  const glm::vec3 eye(view_.camX, view_.camY, view_.camZ);
  for (const auto& b : boards_) {
    const glm::vec3 at(b.x, b.y, b.z);
    if (glm::length(eye - at) > 80) continue;  // too far off to read
    // its face toward you: the other side when you're behind it (both faces carry the board)
    float f = b.facing;
    if (glm::dot(eye - at, glm::vec3(std::sin(f), 0, std::cos(f))) < 0) f += glm::pi<float>();
    const glm::vec3 right(std::cos(f), 0, -std::sin(f)), down(0, -1, 0);
    const float u = 2.4f / 512;  // metres a unit
    glm::mat4 m(1);
    m[0] = glm::vec4(right * u, 0);
    m[1] = glm::vec4(down * u, 0);
    m[2] = glm::vec4(glm::vec3(std::sin(f), 0, std::cos(f)), 0);
    m[3] = glm::vec4(at - right * 1.2f + glm::vec3(0, 0.6f, 0), 1);  // its top left corner
    text_->beginPlane(viewProj_ * m);
    const glm::vec3 amber = rgb(0xffb000);
    text_->rect(0, 0, 512, 256, rgb(0x0b1a2e), 1);
    text_->write(b.name.substr(0, 24), 16, 40, 30, amber, 0);
    for (size_t i = 0; i < b.rows.size(); i++) {
      const auto& r = b.rows[i];
      text_->write(r.due + " " + r.to.substr(0, 16), 16, 96 + 56 * float(i), 24, amber, 0);
      text_->write(r.status, 16, 122 + 56 * float(i), 24, r.onTime ? rgb(0x7ee07a) : rgb(0xff6b4a), 0);
    }
    if (b.rows.empty()) text_->write("No more trains today", 16, 110, 24, amber, 0);
    text_->end();
  }
}

std::string App::completeLine(const std::string& line) {
  return !line.empty() && line.front() == '/' ? script_->command(line,true) : line;
}

void App::submitLine(const std::string& line) {
  const auto start = line.find_first_not_of(" \t");
  if (start == std::string::npos) return;
  if (line[start] == '/') {
    runConsole(line.substr(start));
    if (line.substr(start) == "/clear") consoleOut_.clear();
  } else {
    consoleOut_ = "You · " + line.substr(start);
    consoleFor_ = 6;
  }
}

void App::runConsole(const std::string& line) {
  const std::string said = script_->command(line);
  std::printf("console: %s\n", line.c_str());
  consoleOut_ = "> " + line + (said.empty() ? "" : "\n" + said);
  consoleFor_ = said.find('\n') != std::string::npos ? 15.0f : 6.0f;  // a long answer (help) stays longer
}

void App::drawPerf(int width, int height) {
  // the stats box, top left, as the web game's: frames a second, frame time, triangles and draws, and the
  // CPU time of each part of the frame (the GPU's shows in the frame time beyond them)
  if (perfText_.empty()) return;
  const float s = height / 720.0f * uiScale_, fs = 11 * s, line = 15 * s;
  text_->begin(width, height);
  const size_t nl = perfText_.find('\n');
  const std::string a = perfText_.substr(0, nl), b = nl == std::string::npos ? "" : perfText_.substr(nl + 1);
  // and where you are, in the world's metres (x east, y up, z south), every frame
  char at[96];
  std::snprintf(at, sizeof at, "x %.1f  y %.1f  z %.1f", view_.x, view_.y, view_.z);
  const std::string c = at;
  const float w = std::max({text_->width(a, fs), text_->width(b, fs), text_->width(c, fs)}) + 16 * s;
  text_->rect(8 * s, 8 * s, w, 3 * line + 10 * s, glm::vec3(0.07f, 0.08f, 0.09f), 0.75f);
  text_->write(a, 16 * s, 8 * s + 5 * s + fs, fs, glm::vec3(1));
  text_->write(b, 16 * s, 8 * s + 5 * s + fs + line, fs, glm::vec3(0.85f));
  text_->write(c, 16 * s, 8 * s + 5 * s + fs + 2 * line, fs, glm::vec3(1));
  text_->end();
}
