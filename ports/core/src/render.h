// Drawing: one shader (sun, sky light, fog, vertex colours) and meshes built on the CPU, uploaded once.
#pragma once

#include <cstdint>
#include <string>
#include <vector>

#include <glm/glm.hpp>

#include "looks.h"

struct Vertex {
  float x, y, z;
  float nx, ny, nz;
  float r, g, b;
  float glow = 0;  // 1 for what lights up at night (window glass)
};

/** Triangles on the CPU, before upload. */
struct Geometry {
  std::vector<Vertex> v;
  std::vector<uint32_t> i;
  /** Coarser versions of it (a terrain grid's): each a range of `i` (offset, count), finest first. */
  std::vector<std::pair<int, int>> lods;
  float gridStep = 0;  // a terrain grid's spacing (m), when it has coarser versions
  void add(const Geometry& o);
  bool empty() const { return i.empty(); }
};

/** A mesh on the GPU, with the box round it for culling. */
/** Bytes of static vertex, index and instance buffers held on the GPU just now (Mesh and Instanced uploads). */
extern long long gpuBytes;

struct Mesh {
  unsigned vao = 0, vbo = 0, ibo = 0;
  int count = 0;
  size_t bytes = 0;  // its buffers' size (counted in gpuBytes)
  std::vector<std::pair<int, int>> lods;  // coarser versions: offsets and counts in the index buffer
  float gridStep = 0;                     // their grid's spacing at full detail (m)
  glm::vec3 lo{0}, hi{0};
  int worldLook = -1;
  glm::vec3 surface{1, 0, 0};
  bool twoSided = false;  // drawn from either face (not culled)
  /** The same shape in a new form (as many vertices, joined alike): into the buffers it has. False if it isn't. */
  bool refill(const Geometry& g);
  void upload(const Geometry& g);
  void free();
  bool ready() const { return count > 0; }
};

struct Frame {
  glm::mat4 viewProj;     // world to clip (for culling, and what's drawn in world coordinates: text)
  glm::mat4 viewProjRel;  // the same with the camera at the origin: meshes are drawn camera-relative (relative())
  glm::vec3 eye;
  glm::vec3 solar{0, 1, 0};
  float cover = 0, mist = 0, flash = 1;
  glm::vec3 sunDir;  // towards the sun
  glm::vec3 sky;     // fog and sky colour
  float fogBeta = 0, fogHeight = 1000;  // the fog (world/fog.ts): extinction at sea level, how fast it thins with height
  std::vector<float> treeFalls, paneHits;
  glm::vec4 beam{0};  // centre at road level and range
  glm::vec3 forward{0};
  float seaLevel = 0;
  float sun = 1, ambient = 0.6f, night = 0;  // from the shared sky (lightingAt)
  bool lamps = false;                        // the street lamps are on
  float time = 0;                            // seconds, for the water's waves
};

/** Many copies of one shape (plants): a matrix and a colour each. */
struct Instanced {
  Mesh shape;  // shared, not owned
  unsigned vao = 0, instances = 0;
  int count = 0;
  size_t bytes = 0;  // its instance buffer's size (counted in gpuBytes)
  glm::vec3 lo{0}, hi{0};
  void upload(const Mesh& shape, const std::vector<float>& matrices, const std::vector<float>& colours);
  /** New matrices and colours for things that move (people): the same buffer, refilled. */
  void update(const Mesh& shape, const std::vector<float>& matrices, const std::vector<float>& colours);
  void free();
};

class Renderer {
 public:
  /** `fogGlsl`: the fog's function (world/fog.ts's FOG_GLSL, from the bundle); `waterGlsl`: the water's look
   * (world/waterLook.ts's WATER_GLSL), the same both renderers. */
  Renderer(const std::string& fogGlsl, const std::string& waterGlsl);
  ~Renderer();
  Renderer(const Renderer&) = delete;
  Renderer& operator=(const Renderer&) = delete;
  /** The ground heights round the camera, for the water's depth (waterLook.ts groundWindow): `size` by `size`,
   * `step` metres apart from (x0, z0). */
  void setGround(const std::vector<float>& heights, int size, float x0, float z0, float step);
  /** The street lamps round (x, z), a matrix each at its foot: what's near one is lit by it (world/lampPools.ts). */
  void setLamps(const std::vector<float>& matrices, float x, float z);
  void drawSky();
  void begin(const Frame& f, int width, int height);
  /** Draw calls and triangles since begin(): the stats box. */
  int draws = 0;
  long triangles = 0;
  /** Draw `m` moved by `model`. `offset` pushes it back in depth (for the backdrop under the tiles). */
  /** `lod` above 0: a coarser version of it, if it has one (1 the first). */
  /** `look`: what it's made of (Looks' index; -1 plain). */
  void draw(const Mesh& m, const glm::mat4& model = glm::mat4(1), bool offset = false, int lod = 0, int look = -1);
  /** Indoors: the room's box (cx, cz, ux, uz, hu, hv, floor) the ground isn't drawn in; outdoors, none. */
  void setCut(bool indoors, const float box[7]);
  /** Whether what's drawn next is the ground (cut, indoors) or not. */
  void cutGround(bool ground);
  /** The castle's walls, floodlit from round (x, z), their foot at `foot` where the ground under them isn't known,
   * this brightly (0: not, and nothing else is). */
  void setFlood(float x, float z, float foot, float strength);
  /** `alpha` below 1: see-through (draw it after the solid things); `unlit`: its own colour, as a flame. */
  void draw(const Instanced& m, const glm::mat4& model = glm::mat4(1), float alpha = 1, bool unlit = false, int look = -1, bool trees = false);
  /** The world's looks (their photos and details), for draws that name one; none: everything plain. */
  void setLooks(const Looks* looks);
  /** Draw with ERYRI's shaders (its scans: setLooks with ERYRI's looks) or Classic's. ERYRI's are compiled the first
   * time; if they won't, it's Classic still, `why` says why, and it returns false. */
  bool useEryri(bool on, std::string& why);
  /** Whether a box is in front of the camera and within `range` of it (a cheap cull). */
  bool visible(const glm::vec3& lo, const glm::vec3& hi, float range) const;

 private:
  struct Program {
    unsigned id = 0;
    int viewProj = -1, model = -1, sun = -1, sky = -1, eye = -1, fog = -1, light = -1, mat = -1;
    int surface = -1;
    int photo = -1, photoTone = -1, photoK = -1, detail = -1, detailK = -1;
    int water = -1, time = -1, groundK = -1, cutA = -1, cutB = -1, flood = -1, lampsK = -1, beam = -1, forward = -1, paneHits = -1, trees = -1, treeCount = -1;
    int origin = -1, skins = -1, skinMean = -1, skinDepth = -1;  // the buildings' scans (looks.h Skins)
    int packed = -1, weather = -1, cliff = -1;  // ERYRI's (-1 in Classic's)
  };
  std::string fs_;  // the fragment shader's source (the fog's and the water's functions in front)
  Program make(bool instanced, bool eryri) const;
  unsigned ground_ = 0;          // the ground window's texture (unit 4)
  float flood_ = 0;               // how brightly what's drawn now is floodlit (setFlood)
  bool cutOn_ = false;           // indoors: the ground cut from the room (setCut)
  float cut_[7] = {0, 0, 1, 0, 0, 0, 0};
  int cutting_ = -1;             // what the programs have been told (0, 1; -1: not yet)
  unsigned lampMap_ = 0;         // the lamps' map (unit 11), and the lamps in it
  std::vector<float> lamps_, lampPixels_;
  float lampsK_[3] = {0, 0, 1};  // its west and north edges, 1/width
  float groundK_[4] = {0, 0, 1, 1};  // its west and north edges, 1/step, size
  const Looks* looks_ = nullptr;
  glm::mat4 lastPlainModel_{1};
  bool plainModelSet_ = false;
  int plainLook_ = -1;  // the look the plain program has set
  void look(const Program& p, int k);
  Program plain_, instanced_;
  Program plainE_, instancedE_;  // ERYRI's (docs/eryri.md), once chosen
  unsigned skyProgram_ = 0, cloud_ = 0, skyVao_ = 0;
  void makeSky();
  bool eryriReady_ = false;
  const Program* plainP_ = &plain_;  // the programs drawing now: Classic's or ERYRI's
  const Program* instancedP_ = &instanced_;
  void use(const Program& p);
  /** A model matrix with the camera's position taken out (in double precision): drawn with viewProjRel, every
   * vertex is a small number however far from the world's origin (float32 steps are 4-8 mm 40-130 km out). */
  glm::mat4 relative(const glm::mat4& model) const;
  Frame frame_{};
  glm::vec4 planes_[6]{};
  const Program* bound_ = nullptr;
  glm::vec3 surface_{1, 0, 0};
  int instanceLook_ = -2;
  void bind(const Program& p);
};

glm::vec3 rgb(uint32_t hex);
