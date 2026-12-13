// The game, for every native port: the world streamed in around you and drawn, and the rules run
// from the logic bundle. A port's shell (ports/sdl/) gives it a GL context, the controller and the
// time, and calls frame() once a frame.
#pragma once

#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

#include "builder.h"
#include "geometry.h"
#include "render.h"
#include "script.h"
#include "text.h"
#include "world.h"

struct AppConfig {
  std::string worldDir;     // public/world/, ending in '/'
  std::string logicSource;  // the logic bundle's text
  std::string fontFile;     // a TrueType font for the HUD
  std::string lang = "en";
  float startX = 109, startZ = 140;  // Harlech
  float startMinutes = -1;           // the time of day to start at (-1: mid-morning)
  bool highDetail = true;            // finer tree crowns
};

class App {
 public:
  explicit App(const AppConfig& cfg);
  void frame(const PadInput& pad, float dt, int width, int height);
  const View& view() const { return view_; }
  const Sky& sky() const { return sky_; }

 private:
  struct Cell {
    Mesh roads, walls, roofs, glass, frames, doors;
    Instanced trees, bushes;
    bool ready = false;  // false while the builder is on it
    void free();
  };
  void stream();
  void hud(int width, int height);

  World world_;
  std::unique_ptr<Script> script_;
  std::unique_ptr<Renderer> renderer_;
  std::unique_ptr<Text> text_;
  std::unique_ptr<Builder> builder_;
  Mesh backdrop_, sea_, water_, figure_, treeShape_, bushShape_;
  std::vector<Mesh> tiles_;
  std::unordered_map<int64_t, Cell> cells_;
  View view_;
  Sky sky_;
};
