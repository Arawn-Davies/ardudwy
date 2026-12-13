// The game's rules, from the web game's own code: the logic bundle (src/shared/port.ts, built by
// ports/core/js/vite.config.ts) run in QuickJS. C++ hands it the ground and the controller and gets
// back where everything is.
#pragma once

#include <cstdint>
#include <functional>
#include <string>
#include <unordered_map>


struct PadInput {
  float moveX = 0, moveY = 0, lookX = 0, lookY = 0;
  bool run = false, jump = false;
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

  /** A number from the shared look (src/shared/look.ts), e.g. "SEA_LEVEL", "WALL_COLOUR". */
  double look(const std::string& name);
  /** The land-cover colours, by class name. */
  std::unordered_map<std::string, uint32_t> coverColours();

  std::function<float(float, float)> floorAt;

 private:
  struct Impl;  // the QuickJS runtime and values, kept out of this header
  Impl* impl_ = nullptr;
};
