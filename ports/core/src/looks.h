// What the world's surfaces are made of (src/world/materials.ts, baked as looks.json with its textures): each
// look's photograph and surface detail, on the GPU, for the renderer to lay on by world position as the web
// game does (photo.ts, surfaces.ts).
#pragma once
#include <string>
#include <unordered_map>
#include <vector>

struct SurfaceLook {
  // the photograph: 0 none, 1 from above (ground, roads), 2 from all sides (walls, roofs, the castle)
  int photo = 0;
  bool brightness = false;  // its brightness only, keeping the surface's own colour (the grass)
  float photoScale = 1, wash = 0, relief = 1, gain = 2;
  unsigned colour = 0, normal = 0;  // textures (sRGB colour, linear relief)
  // the surface detail, where there's no photograph: 0 none, 1 from above, 2 from all sides
  int detail = 0;
  float detailScale = 1, strength = 0;
  unsigned detailMap = 0;
  // shaded as water (world/waterLook.ts): the sea and the lakes
  bool water = false;
};

class Looks {
 public:
  /** Read looks.json and its textures from the baked world (`worldDir`, ending in '/'). A look whose
   * textures aren't there draws plain (its photo falls back to its detail, else nothing). */
  explicit Looks(const std::string& worldDir);
  ~Looks();
  /** A look by name (as each baked mesh names it): its index, or -1 (plain). */
  int index(const std::string& name) const;
  const SurfaceLook& at(int k) const { return looks_[size_t(k)]; }
  bool empty() const { return looks_.empty(); }

 private:
  std::vector<SurfaceLook> looks_;
  std::unordered_map<std::string, int> byName_;
  std::vector<unsigned> textures_;
};
