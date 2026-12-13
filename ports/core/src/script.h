// The game's rules, from the web game's own code: the logic bundle (src/shared/port.ts, built by
// ports/core/js/vite.config.ts) run in QuickJS. C++ hands it the ground and the controller and gets
// back where everything is.
#pragma once

#include <cstdint>
#include <functional>
#include <string>
#include <unordered_map>
#include <vector>


struct PadInput {
  float moveX = 0, moveY = 0, lookX = 0, lookY = 0;
  bool run = false, jump = false;
};

/** A geometry's arrays from the JS side: positions, normals, colours (if any), indices (if any). */
struct Arrays {
  std::vector<float> position, normal, colour;
  std::vector<uint32_t> index;
};

/** A square's buildings, built by the web game's own builders. */
struct BuildingParts {
  Arrays walls, roofs, glass, frames, doors;
};

/** Plants in a square: a 4x4 matrix (column-major) and a colour each. */
struct Plants {
  int count = 0;
  std::vector<float> matrices, colours;
};

/** The clock, the weather and the light, from the web game's own sky. */
struct Sky {
  float minutes = 0, sunX = 0, sunY = 1, sunZ = 0, sunStrength = 1, ambient = 0.6f, fog = 0, rain = 0, night = 0;
  bool lampsOn = false;
  std::string time, date, weather, moon;
};

struct View {
  float x = 0, y = 0, z = 0, yaw = 0, pitch = 0;
  float camX = 0, camY = 0, camZ = 0, lookX = 0, lookY = 0, lookZ = 0;
  std::string place;
};

class Script {
 public:
  /** Run the bundle `source`; `floorAt` is the ground the player walks on. Throws if the bundle fails. */
  Script(const std::string& source, std::function<float(float, float)> floorAt);
  ~Script();
  Script(const Script&) = delete;
  Script& operator=(const Script&) = delete;

  /** Put the player at (x, z), with the place names (places.json's text) and a language ("en" or "cy"). */
  void createPlayer(float x, float z, const std::string& placesJson, const std::string& lang);
  View step(const PadInput& pad, float dt);

  /** The world's buildings and plants (buildings.json's text, trees.bin and bushes.bin). */
  void createWorld(const std::string& buildingsJson, const std::vector<uint8_t>& trees, const std::vector<uint8_t>& bushes);
  BuildingParts buildingsIn(float x0, float z0, float x1, float z1);
  Arrays plantShape(const std::string& kind, bool high);
  Plants plantsIn(const std::string& kind, float x0, float z0, float x1, float z1);
  void createSky();
  Sky tickSky(float dt);
  void setTime(float minutes);

  /** A number from the shared look (src/shared/look.ts), e.g. "SEA_LEVEL", "WALL_COLOUR". */
  double look(const std::string& name);
  /** The land-cover colours, by class name. */
  std::unordered_map<std::string, uint32_t> coverColours();

  std::function<float(float, float)> floorAt;

 private:
  struct Impl;  // the QuickJS runtime and values, kept out of this header
  Impl* impl_ = nullptr;
};
