// The game, for every native port. The world is the web game's own, built by its loader on the world
// thread (builder.*) and mirrored here as meshes; the rules (walking, the camera, the sky, the place
// names) are the web game's own, run from the logic bundle. This does the drawing and the HUD. A port's
// shell (ports/sdl/) gives it a GL context, the controller and the time, and calls frame() each frame.
#pragma once

#include <memory>
#include <string>
#include <unordered_map>

#include <glm/glm.hpp>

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
};

class App {
 public:
  explicit App(const AppConfig& cfg);
  void frame(const PadInput& pad, float dt, int width, int height);
  const View& view() const { return view_; }
  const Sky& sky() const { return sky_; }
  /** Whether the world thread has the world up yet. */
  bool worldReady() const { return builder_->ready(); }

 private:
  struct Item {
    Mesh mesh;
    Instanced instanced;  // set for an instanced mesh (trees, bushes)
    glm::mat4 model{1};
    glm::vec3 lo{0}, hi{0};  // bounds in the world
    bool shown = true;
  };
  void apply(WorldUpdate& u);
  float floorAt(float x, float z) const;
  void hud(int width, int height);

  World world_;  // the coarse heights: the ground until the web game's own has come
  std::unique_ptr<Script> script_;
  std::unique_ptr<Builder> builder_;
  std::unique_ptr<Renderer> renderer_;
  std::unique_ptr<Text> text_;
  std::unordered_map<int, Item> items_;
  FloorPatch floor_;
  Mesh sea_, figure_;
  View view_;
  Sky sky_;
};
