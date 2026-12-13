// The game, for every native port: the world streamed in around you and drawn, and the rules run
// from the logic bundle. A port's shell (ports/sdl/) gives it a GL context, the controller and the
// time, and calls frame() once a frame.
#pragma once

#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

#include "geometry.h"
#include "render.h"
#include "script.h"
#include "world.h"

struct AppConfig {
  std::string worldDir;     // public/world/, ending in '/'
  std::string logicSource;  // the logic bundle's text
  std::string lang = "en";
  float startX = 109, startZ = 140;  // Harlech
};

class App {
 public:
  explicit App(const AppConfig& cfg);
  void frame(const PadInput& pad, float dt, int width, int height);
  const View& view() const { return view_; }

 private:
  struct Cell {
    Mesh roads, buildings;
  };
  void stream();

  World world_;
  std::unique_ptr<Script> script_;
  std::unique_ptr<Renderer> renderer_;
  Mesh backdrop_, sea_, water_, figure_;
  std::vector<Mesh> tiles_;
  std::unordered_map<int64_t, Cell> cells_;
  View view_;
};
