// The game's rules, from the web game's own code: the logic bundle (src/shared/port.ts, built by
// ports/core/js/vite.config.ts) run in QuickJS. C++ hands it the ground and the controller and gets
// back where everything is.
#pragma once

#include <cmath>

#include <cstdint>
#include <functional>
#include <string>
#include <unordered_map>
#include <vector>


struct PadInput {
  bool away = false;  // the game's window isn't in front
  bool findPlace = false, eraseLetter = false;
  std::string searchText;
  float moveX = 0, moveY = 0, lookX = 0, lookY = 0;
  bool run = false, jump = false;
  float throttle = 0, brake = 0;  // the triggers, 0 to 1
  bool use = false;               // Y, pressed this frame: in or out of a car
  bool fly = false;               // −, pressed this frame: fly the camera freely, or walk from where it is
  bool sink = false;              // B held: flying, sink
  bool lb = false;                // LB held: the weapon wheel
  bool summon = false;            // R3 pressed: your car brought to you (or the garage, for a write-off)
  // pressed this frame (not held): the menu's buttons
  bool plus = false, a = false, b = false, up = false, down = false, left = false, right = false, rb = false, x = false;
  // the desktops' keyboard and mouse (src/input/keymap.ts): the actions held and pressed this frame (the
  // rules turn them into the above, for what you're doing), the mouse moved (pixels), the map's zoom
  // (+/−, the wheel: notches in), and the corner map shown or hidden (N)
  std::vector<std::string> keysHeld, keysPressed;
  float mouseDX = 0, mouseDY = 0;
  int zoom = 0;
  float menuWheel = 0;  // fractional trackpad deltas while paused
  int wheel = 0;  // the mouse wheel, notches this frame (up positive): the large map's zoom, else the rules' scroll
  // the pointer while the mouse is free (drawable pixels; -1: none), and a left click this frame (the menu's)
  float pointerX = -1, pointerY = -1;
  bool click = false;
  bool drag = false;  // the left button held with the pointer free (the large map: dragged round)
  bool doubleClick = false;  // a left double-click with the pointer free, this frame (the large map: go there)
  bool rightClick = false;   // a right click with the pointer free, this frame (the large map: a waypoint there)
  bool keyboard = false;  // a desktop with no controller connected (the hints name the keys, not the buttons)
  bool cornerMap = false;
};

/** The HUD: health, sanity, police, cash, what's in your hand; and the screen when you go down. */
struct HudView {
  float scale = 1, pitch = 0, roll = 0;
  std::string speed, altitude, heading, climb, flightGear, flightStatus;
  bool flightAlert = false;
  float health = 100, sanity = 100;
  int wanted = 0, maxWanted = 5;
  double cash = 0;  // pounds and pence (as an int, a £4.20 pint left £95 showing for £95.80)
  std::string weapon, word, cause;
  std::string waypoint;  // "Waypoint 1.2 km" (empty: none set), under the place name
};

/** The pause menu's page showing, from the shared menu (src/ui/menuModel.ts). */
struct MenuView {
  struct Item {
    std::string kind, text;
    bool wide = false, done = false, focused = false;
    float at = -1;  // a slider's place, 0 to 1 (-1: not a slider)
  };
  bool open = false, quit = false, h1 = false, grid = false;
  int portrait = 0;
  float portraitZoom = 0;
  std::string title, restart;
  std::vector<Item> items;
};

/** A geometry's arrays from the JS side: positions, normals, colours (if any), indices (if any). */
struct Arrays {
  std::vector<float> position, normal, colour, code;  // (code: its scan, or its window: src/world/skins.ts)
  std::vector<uint32_t> index;
};

/** The clock, the weather and the light, from the web game's own sky. */
struct Sky {
  float cover = 0;
  float minutes = 0, sunX = 0, sunY = 1, sunZ = 0, sunStrength = 1, ambient = 0.6f, fog = 0, rain = 0, night = 0;
  bool lampsOn = false;
  float floodRise = 0, quake = 0;
  float fogBeta = 0, fogHeight = 1000;  // the fog (world/fog.ts)  // a storm surge's rise (m); an earthquake's shake
  bool lightning = false;          // lightning struck this tick
  std::string time, date, weather, moon;
};

struct View {
  float x = 0, y = 0, z = 0, yaw = 0, pitch = 0;
  float camX = 0, camY = 0, camZ = 0, lookX = 0, lookY = 0, lookZ = 0;
  std::string place;
  bool driving = false, flying = false;
  float mph = 0;
  std::vector<float> treeFalls, paneHits;
  bool headlights = false;
  float beamYaw = 0, beamPitch = 0;
  float nitroTank = -1;  // in a vehicle, its nitrous (0 to 1; -1 on foot)
  bool nitroOn = false;  // burning it
  std::string hint, vehicle, drink;
  // someone talking to you: what they say, your choices, the highlighted one (-1: nobody)
  std::string talkSay;
  std::vector<std::string> talkChoices;
  int talkPick = -1;
  // what you've taken does to the view: a roll, the field of view's scale, a colour matrix and a blur
  float roll = 0, fovScale = 1, blur = 0, scope = 0;
  float sceneScale = 0;  // adaptive resolution, zero for native pixels
  float nearPlane = 0.5f;  // the camera's near plane (m): in close while riding in a carriage
  // the camera's up, when the rules give one (flying: the aircraft's chase camera through a loop); else the sky's
  float upX = 0, upY = 0, upZ = 0;
  std::string panel;  // text over the game (the timetable), or empty
  // the weapon wheel while LB's held: each slot's name, weapon and "n of m", empty or not; which is pointed at
  struct WheelSlot {
    std::string label, weapon, more;
    bool empty = false;
  };
  std::vector<WheelSlot> wheel;
  int wheelHover = -1;
  std::string wheelCurrent;
  float colour[9] = {1, 0, 0, 0, 1, 0, 0, 0, 1}, offset[3] = {0, 0, 0};
  bool filtered() const {
    static const float id[9] = {1, 0, 0, 0, 1, 0, 0, 0, 1};
    for (int k = 0; k < 9; k++)
      if (std::abs(colour[k] - id[k]) > 1e-4f) return true;
    return blur > 0 || offset[0] != 0 || offset[1] != 0 || offset[2] != 0;
  }
};

class Script {
 public:
  /** Run the bundle `source`; `floorAt` is the ground the player walks on. Throws if the bundle fails. */
  /** `storageDir` (ending in '/', or empty for none) backs the JS side's localStorage: a file a key. */
  Script(const std::string& source, std::function<float(float, float)> floorAt, const std::string& storageDir = "", const std::string& region = "");
  /** Your settings and God Mode as you left them; the language kept ("en" or "cy"). */
  std::string loadSettings();
  /** Carry on where you left off: true (and where you are) if there was a game saved. */
  bool loadGame(float& x, float& z);
  void saveGame();
  /** True once after the menu's "Command console": ask for a line. */
  bool wantsConsole();
  /** What's sounding now, for the mixer (mixer.h VoiceAsked, one after another). Call it every frame, `paused` with
   * the menu up; `away`: another window's in front. */
  std::vector<float> soundFrame(float dt, bool paused, bool away);
  /** Run a console line: what it says back (lines split by '\n'). */
  std::string command(const std::string& line, bool complete = false);
  ~Script();
  Script(const Script&) = delete;
  Script& operator=(const Script&) = delete;

  /** Put the player at (x, z), with the place names (places.json's text) and a language ("en" or "cy"). */
  void createPlayer(float x, float z, const std::string& placesJson, const std::string& lang);
  View step(const PadInput& pad, float dt);

  void createSky();
  Sky tickSky(float dt);
  void setTime(float minutes);

  /** Everything solid (solids.bin's bytes), for walking round; returns how many footprints. */
  int setSolids(const std::vector<uint8_t>& bytes, float tileSize);
  // The world held by sector (port.ts): which to hold round (x, z), a sector read, one let go, and all merged again
  int setSectors(const std::string& json, float radius);
  std::string sectorUpdate(float x, float z);  // JSON {fetch: [keys], drop: [keys]}
  void addSector(const std::string& key, const std::vector<uint8_t>& solids, const std::string& decks, const std::string& roads, const std::string& buildings, float x = 0, float z = 0);
  /** A whole-map file (`kind`: places, water, airfield, sectors) with the joined worlds' own added, moved to where
   * they stand (src/world/joined.ts). */
  struct Joined {
    float x = 0, z = 0;
    std::string text;
  };
  /** The counties joined on (JSON [{region, x, z}]), told before a game's loaded. */
  void setJoins(const std::string& json);
  std::string joined(const std::string& kind, const std::string& text, const std::vector<Joined>& others);
  void dropSector(const std::string& key);
  void relayerSectors(float tileSize);
  /** The sectors read, indexed for up to `ms` (0: all now). True when it's time to relayerSectors. */
  bool sectorWork(double ms);
  /** Indoors, the room's box the ground isn't drawn in (cx, cz, ux, uz, hu, hv, floor); false outdoors. */
  bool groundCut(float out[7]);
  /** Going to another region (flown past this one's edge): what you carry (its "to" the region), once; else "". */
  std::string travelPending();
  /** The renderer chosen in the menu (port.ts nativeVideo): ERYRI or not, and its texture quality (1, 2 or 4). */
  void nativeVideo(bool& eryri, int& textures, float& distance);
  /** ERYRI couldn't start (`reason`): the menu's back on Classic, kept, and the player told. */
  void nativeEryriFailed(const std::string& reason);
  /** Arriving from another region: what was carried taken up, you on approach; false if it wasn't for here. */
  bool arrive(const std::string& text);
  /** Bytes the script's heap has from malloc just now. */
  size_t heapBytes() const;
  /** No whole clean-up of the heap until it's this many bytes: one stops the game for a sixth of a second. */
  void cleanUpAt(size_t bytes);
  /** The heap size its next whole clean-up is due at, in bytes: it moves each time one has been done. */
  size_t cleanUpDueAt() const;
  /** What the heap holds, counted (objects, strings, arrays and their elements, binary buffers). */
  std::string heapReport() const;

  /** The buildings (buildings.json's text), for their doors and rooms; returns how many. */
  int setBuildings(const std::string& json);

  /** Llanbedr airfield (airfield.json's text): its runways, aprons and hangars, for its aircraft. */
  int setAirfield(const std::string& json);
  /** The lakes and the reservoir (water.json): where cars stop, and the reservoir's private land. */
  int setWater(const std::string& json);

  /** The trains (railway-built.json's text), on the floor; returns how many stations. */
  int createTrains(const std::string& railJson);

  /** The people and the traffic (roads-public.json's text): their shapes once, then each frame each shape's instances. */
  void createTown(const std::string& roadsJson);
  /** The bake's decks.json (every deck stood on, exactly: the floor grid's too coarse for a footbridge). */
  void setDecks(const std::string& decksJson);
  struct Shape {
    Arrays arrays;
    uint32_t hex = 0xffffff;
    float glow = 0;
    float roughness = 1, metalness = 0, detailKind = 0;
    bool twoSided = false;  // seen from either face (three.js's DoubleSide): not culled
  };
  std::vector<Shape> townShapes();
  struct Instances {
    std::vector<float> matrices, colours;
  };
  std::vector<Instances> stepTown(float x, float z, float dt, float minutes, float camX, float camZ, bool lampsOn);

  /** Things that move (your figure, your car): new shapes (sent once, by id), then each shape's matrices this frame. */
  struct MoverShape {
    int id;
    Shape shape;
    std::string look;
    std::vector<uint8_t> bone;  // a body's (body.h): the bones its points go with
    std::vector<float> share;
  };
  /** Where a body's bones are now, 16 numbers each. */
  struct MoverSkin {
    int id;
    std::vector<float> matrices;
  };
  struct MoverDraw {
    int id;
    std::vector<float> matrices, colours;
    float alpha = 1;     // the material's opacity (below 1: see-through)
    bool unlit = false;  // a flame or smoke: its own colour, not lit
  };
  /** The movers seen from the camera at (camX, camZ): those too far off to see are left out. */
  /** `removed`: shapes no longer in the scene, to free. */
  void moversFrame(std::vector<MoverShape>& added, std::vector<MoverDraw>& draws, float camX = 0, float camZ = 0, std::vector<int>* removed = nullptr, std::vector<MoverSkin>* skins = nullptr);

  HudView hud();
  /** The maps' markers (the web game's, ui/mapMarkers.ts). */
  struct Mark {
    float x, z, size;
    uint32_t colour;
    std::string shape, label;
  };
  std::vector<Mark> mapMarks();
  /** The waypoint (src/ui/waypoint.ts): set at (x, z), or cleared if one's within `near` metres of it. */
  void waypointAt(float x, float z, float near);
  /** A castle's walls, first drawn, within this box: its floodlights go round them. */
  void castleAt(float x0, float z0, float x1, float z1);
  /** The flight between regions `t` seconds in (src/region/crossing.ts): the black, the scene over it, whether
   * it's time to go, and the clouds (x, y 0 to 1, r, shade) for a view `width` pixels across. */
  struct Crossing {
    float black = 0, scene = 0;
    bool go = false;
    float dir = 1, since = 0;  // which way (1 east, -1 west), and seconds into the scene
    std::string text;          // what's said: where you're going
    std::vector<float> clouds;
  };
  Crossing crossingFrame(float t, float width);
  /** The waypoint for the maps: whether there's one, where, and the way there (x, z pairs). */
  struct Way {
    bool set = false;
    float x = 0, z = 0;
    std::vector<float> route;
  };
  Way mapWay();
  /** The large map's road names and numbers (src/ui/roadLabels.ts), in its pixels from its top left. */
  struct RoadLabel {
    std::string text, shield;  // shield: "" (a name along the road), "green" or "white"
    float px, py, angle;
  };
  std::vector<RoadLabel> mapRoadLabels(float cx, float cz, float range, float size, float letter);
  /** Where a new game starts in the region (world metres). */
  void regionStart(float& x, float& z);
  /** The departure boards near (x, z): where each stands, its station, its next departures. */
  struct Board {
    float x, y, z;
    std::string name;
    float facing;  // radians, 0 faces +z: across the line, as the web game's board on its posts
    struct Row {
      std::string due, to, status;
      bool onTime;
    };
    std::vector<Row> rows;
  };
  std::vector<Board> boards(float x, float z);
  /** The desktops' keyboard and mouse map from the rules (src/input/keymap.ts), as JSON. */
  std::string keymap();
  /** You, at (x, z) (the large map's "go there"). */
  void teleport(float x, float z);
  /** Face `heading` (radians). */
  void face(float heading);
  /** The splash's line `seconds` into the load (src/ui/loading.ts), from `start`, in `lang`. */
  std::string loadingLine(float seconds, int start, const std::string& lang);

  /** The pause menu, with `about` on its About page. */
  void createMenu(const std::string& about, const std::string& worlds);
  /** "toggle", "back", "choose", "up", "down", "left" or "right". */
  float turnPreview(float travel, float x, float y, float dt);
  void menuCommand(const std::string& name);
  MenuView menuView();

  /** A number from the shared look (src/shared/look.ts), e.g. "SEA_LEVEL", "WALL_COLOUR". */
  double look(const std::string& name);
  /** A text constant the bundle exports (FOG_GLSL). */
  std::string text(const std::string& name);
  /** The land-cover colours, by class name. */
  std::unordered_map<std::string, uint32_t> coverColours();

  std::function<float(float, float)> floorAt;
  std::function<bool(float, float, bool)> wooded;

 private:
  struct Impl;  // the QuickJS runtime and values, kept out of this header
  Impl* impl_ = nullptr;
};
