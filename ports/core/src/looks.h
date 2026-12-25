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
  // ERYRI's scans (docs/eryri.md, photo.ts): occlusion in red and roughness in green of `mask` (packed), broad
  // weathering of hue and exposure, and steep ground in the cliff's rock (its colour, relief and mask)
  bool packed = false, weathering = false;
  unsigned mask = 0;
  unsigned cliffColour = 0, cliffNormal = 0, cliffMask = 0;
};

/** The scans buildings and streets are drawn in (src/world/skins.ts), as two texture arrays: colour, and relief with
 * roughness and occlusion; and each one's average colour with 1 / metres, and its relief and contrast. */
struct Skins {
  unsigned colour = 0, surface = 0;
  std::vector<float> mean, depth;
  /** Read them from the baked world, `size` pixels a side. None (0) if any of its files isn't there: a world baked
   * before them, whose buildings don't ask for them. */
  Skins(const std::string& worldDir, const std::string& table, int size);
  ~Skins();
  Skins(const Skins&) = delete;
  Skins& operator=(const Skins&) = delete;
};

class Looks {
 public:
  /** The skins drawn with these looks (kept by whoever made them). */
  const Skins* skins() const { return skins_; }
  void setSkins(const Skins* s) { skins_ = s; }
  /** Read looks.json and its textures from the baked world (`worldDir`, ending in '/'). A look whose
   * textures aren't there draws plain (its photo falls back to its detail, else nothing). */
  explicit Looks(const std::string& worldDir);
  /** ERYRI's: Classic's looks (the same, in the same order: a mesh's look is the same index in either), the ones
   * with a scan drawn with it (looks-eryri.json), each map `shrink` times smaller (Texture quality: 1, 2 or 4).
   * failed() says why, if it can't be drawn (a scan that wouldn't load): then it's Classic. */
  Looks(const std::string& worldDir, int shrink);
  const std::string& failed() const { return failed_; }
  ~Looks();
  /** A look by name (as each baked mesh names it): its index, or -1 (plain). */
  int index(const std::string& name) const;
  const SurfaceLook& at(int k) const { return looks_[size_t(k)]; }
  bool empty() const { return looks_.empty(); }

 private:
  const Skins* skins_ = nullptr;
  std::vector<SurfaceLook> looks_;
  std::unordered_map<std::string, int> byName_;
  std::vector<unsigned> textures_;
  std::string failed_;
  void read(const std::string& worldDir, int shrink, bool eryri);
};
