// The game, for every native port. The world is the web game's own, baked on the computer
// (ports/core/js/bake.ts) and streamed here from the card (pack.*); the rules (walking, the camera, the
// sky, the place names) are the web game's own, run from the logic bundle. This draws them and the HUD.
// A port's shell (ports/sdl/) gives it a GL context, the controller and the time, and calls frame().
#pragma once

#include <set>
#include <chrono>
#include <functional>
#ifndef __SWITCH__
#include <future>
#endif
#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

#include <glm/glm.hpp>

#include "geometry.h"
#include "map.h"
#include "pack.h"
#include "postfx.h"
#include "render.h"
#include "body.h"
#include "script.h"
#include "text.h"

struct AppConfig {
  std::string worldDir;     // the baked world (pack.json, pack.bin, floor.bin) and places.json, ending in '/'
  std::string logicSource;  // the logic bundle's text
  std::string installedWorlds;
  Script::Crossing flight;  // arriving out of the flight between regions, as the host last drew it (scene 0: not)
  std::string region;       // the region played (its pack's id: the logic's ?region=); empty: the default
  std::string fontFile;     // a TrueType font for the HUD
  std::string lang = "en";
  float startX = NAN, startZ = NAN;  // where a new game starts (not given: the region's)
  float startYaw = NAN;              // facing (radians), if given
  float startMinutes = -1;           // the time of day to start at (-1: mid-morning)
  /** Where the game, the settings and God Mode are kept, ending in '/' (empty: nothing kept, as in shots). */
  std::string saveDir;
  bool langGiven = false;
  /** Asks for a line of text (the Switch's own keyboard): what was typed, or empty. */
  std::function<std::string(const std::string& header)> askText;
  /** Console lines run once the game's up (for testing on the desktop: --command). */
  std::vector<std::string> commands;
  /** Told every frame what should be sounding: `count` voices (mixer.h), for the shell's audio. */
  std::function<void(const float* voices, size_t count)> playVoices;            // --lang given: it, not the one kept
  /** Told how far the start has got (0 to 1) and the splash's line, to show it: the shell redraws the splash. */
  std::function<void(float, const std::string&)> progress;
};

class App {
 public:
  explicit App(const AppConfig& cfg);
  ~App();
  void frame(const PadInput& pad, float dt, int width, int height);
  /** The display's refresh rate (Hz): a frame each refresh is on time, however slow the display. */
  void setRefresh(int hz) { frameBudget_ = 1.f / float(std::clamp(hz, 30, 60)); }
  /** Whether the pause menu is up (the desktops leave the mouse free while it is). */
  void submitLine(const std::string& line);
  std::string completeLine(const std::string& line);
  std::string chatDraft;
  bool menuOpen() const { return menu_.open; }
  /** The large map's up: the mouse is free on it (its pointer drags it round, its wheel zooms). */
  bool searchingMap() const { return bigOpen_ && searchActive_; }
  bool bigMapOpen() const { return bigOpen_; }
  /** The desktops' keyboard and mouse map, from the rules (JSON). */
  std::string keymap();
  /** Put the view at a reference view (the bench's): there, facing `yaw`, at `time` (HH:MM) in `weather`. */
  void benchView(float x, float z, float yaw, const std::string& time, const std::string& weather);
  const View& view() const { return view_; }
  const Sky& sky() const { return sky_; }
  /** The ground round the start is read before play, so the world is always ready. */
  bool worldReady() const { return true; }
  /** Quit Game was chosen in the menu. */
  bool quit() const { return menu_.quit || !menu_.restart.empty() || !travelTo_.empty(); }
  /** Flown past this region's edge: the region to go to (the host starts it, what you carry left for it in the
   * save folder's travel.json); empty otherwise. */
  const std::string& restart() const { return menu_.restart; }
  const std::string& travelTo() const { return travelTo_; }
  /** The flight between regions as it stands (none: scene 0), its clouds moved on `dt` seconds, and drawn: the host
   * keeps it up while the other region loads, and that one's App comes down out of it (AppConfig's flight). */
  const Script::Crossing& crossing() const { return crossing_; }
  static void driftCrossing(Script::Crossing& c, float dt, float width);
  static void drawCrossing(Text& text, const Script::Crossing& crossing, int width, int height, float uiScale = 1.0f);

 private:
  struct Drawn {
    Mesh mesh;
    Instanced instanced;
    Mesh farMesh;          // trees: a cheap shape for far off
    Instanced farInstanced;
  };
  struct Unit {
    enum State { Out, Loading, In } state = Out;
    bool shown = false;
    std::vector<Drawn> drawn;  // one per mesh, in the pack's order
  };
  void upload(LoadedUnit& u);
  void stream(float x, float z);
  std::vector<glm::vec3> railProfile_;
  float cutBed(float x, float z, float terrain) const;
  float floorAt(float x, float z) const;
  /** A world in sectors: hold those round (x, z) (read the new ones, let the far ones go, and the script merges them). */
  void holdSectors(float x, float z, bool now);
  struct SectorData {
    std::vector<std::pair<int, int>> tiles;
    std::vector<uint16_t> heights;
    std::vector<uint8_t> solids;
    std::string decks, roads, buildings;
    Pack::Place at;
  };
  static SectorData readSector(std::string dir, Pack::Place at);
  /** The worlds the map's made of (the folder's own, then joined.json's), and which each sector is from. */
  std::vector<Pack::Place> worlds_;
  std::string skinsDir_;  // whose folder the building scans are read from
  std::unordered_map<std::string, std::pair<int, std::string>> sectorFrom_;  // (its world, and its key there)
  SectorData sectorAt(const std::string& key);
  /** A whole-map file of the map's worlds, as one. */
  std::string joinedText(const std::string& kind);
  void adoptSector(const std::string& key, SectorData data);
#ifndef __SWITCH__
  std::future<SectorData> sectorRead_;
  std::vector<std::string> waitingSectors_;
  std::string readingKey_;
  void pumpSector();
#endif
  /** Whether a unit is read in and let go by how far you are from it (else it's there from the start). */
  static bool byDistance(const PackUnit& u);
  /** The sectors read indexed for up to `ms` (0: all), and the held sectors laid out again once they're done. */
  void relayerIfReady(double ms);
 public:
  /** What's held just now, MB: the script's heap, the GPU's buffers, the 2 m floor (the bench prints it). */
  std::string memoryReport() const;
 private:
  static constexpr double SECTOR_WORK_MS = 4;
  void hud(int width, int height);
  void drawMenu(int width, int height);
  void drawMark(const std::string& shape, float x, float y, float r, glm::vec3 colour);
  void drawMarks(float cx, float cz, float range, float x0, float y0, float w, float h, bool round, bool labels);
  /** The places named on the large map, as the web game's: the towns and villages always, the rest closer in,
   * none over another, outlined to read over anything. */
  void drawPlaceNames(float cx, float cz, float range, float x0, float y0, float w, float h);
  /** The way to the waypoint and its flag (on the round corner map, pinned to the rim when off it). */
  void drawWay(float cx, float cz, float range, float x0, float y0, float w, float h, bool round);
  /** The roads' names along them and their numbers' shields (src/ui/roadLabels.ts), where there's room. */
  void drawRoadLabels(float cx, float cz, float range, float x0, float y0, float w, float h);
  /** The markers' names on the large map, after the places', wherever there's room (none over another). */
  void drawMarkNames(float cx, float cz, float range, float x0, float y0, float w, float h);
  std::vector<glm::vec4> taken_;  // (the large map's names: each one's box, so none is drawn over another)
  bool roomFor(const glm::vec4& box);
  /** Text with a dark edge round it, to read over the map at any zoom. */
  void writeOutlined(const std::string& text, float x, float y, float size, glm::vec3 colour, float align);
  struct MapPlace {
    std::string name, kind;
    float x, z;
  };
  std::vector<MapPlace> places_;  // (places.json: the map's names)
  std::vector<MapPlace> streets_, matches_;
  std::string mapQuery_;
  bool searchActive_ = false;
  int selectedMatch_ = 0;
  bool mapSearch(const PadInput& pad, int width, int height);
  void drawBigMap(int width, int height);
  void drawBoards(int width, int height);
  void drawPerf(int width, int height);

  std::unique_ptr<Pack> pack_;
  std::unique_ptr<Script> script_;
  std::unique_ptr<Renderer> renderer_;
  std::unique_ptr<Skins> skins_, eryriSkins_;  // the buildings' scans, at 512 and (ERYRI, full textures) 1024
  std::unique_ptr<Looks> looks_;  // what the surfaces are made of (photos, details), where drawn
  // ERYRI (docs/eryri.md): its looks (the scans, at the texture quality chosen) while it's the renderer
  std::unique_ptr<Looks> eryriLooks_;
  bool eryriOn_ = false;
  int eryriTextures_ = 0;
  /** The renderer as the menu has it now (Script::nativeVideo): ERYRI's scans and shaders, or Classic's; ERYRI
   * that can't start (a scan that won't load, a shader that won't compile) back to Classic, and the menu told. */
  void applyVideo();
  int lookOf(const PackMesh& pm) const;
  std::unique_ptr<Text> text_;
  std::unique_ptr<MapView> map_;
  PostFX post_;
  std::vector<Unit> units_;
  // the world held by sector (sectors.json): its folder, each held sector's tiles (its floor), and when last looked
  std::string worldDir_;
  std::string saveDir_;           // (travel.json kept there between regions)
  std::string travelGoing_;       // the region you're flying to, while its name shows
  float travelClock_ = 0;         // how long it's shown
  std::string travelTo_;          // set once it's shown: time to go
  float fade_ = 0;                // the screen faded to black (0 to 1): in from black as you arrive
  Script::Crossing crossing_;     // the flight between regions, as you leave (src/region/crossing.ts)
  int screenW_ = 1280;
  bool sectored_ = false;
  std::unordered_map<std::string, std::vector<std::pair<int, int>>> sectorTiles_;
  float sinceSectors_ = 0;
  float detailPressure_ = 0;
  float frameBudget_ = 1.f / 60;  // (setRefresh)
  float flightLod_ = 0, streamedLod_ = 0;
  // In pack order. Recompute the candidate list after moving through its
  // margin. A far terrain range must not force a county-wide sort per frame.
  struct Reach { float x, z, range; int id; };
  float renderDistance_ = 1.f;
  std::vector<Reach> distances_, candidates_;
  float candidatesX_ = 0, candidatesZ_ = 0, streamedX_ = 0, streamedZ_ = 0;
  bool haveCandidates_ = false;
  std::vector<int> activeUnits_;
  std::vector<int> hiddenStandIns_;
  std::vector<int> fixedUnits_;  // the units there from the start (not by distance), in the pack's order
  std::vector<int> drawOrder_;   // this frame's: those and the stream's active ones, merged
  Mesh sea_;
  std::unordered_map<int, Mesh> moverShapes_;     // your figure's and your car's pieces, by id
  std::unordered_map<int, Instanced> movers_;     // and where each is this frame
  std::unordered_map<int, Body> bodies_;          // the figures' bodies among them, to bend
  std::vector<Mesh> townShapes_;  // the people's body parts and the cars' pieces
  std::vector<Instanced> town_;   // and everyone and everything near, a shape at a time
  float seaLevel_ = 0;
  std::chrono::steady_clock::time_point started_ = std::chrono::steady_clock::now();  // the water's clock
  std::set<std::pair<int, int>> castlesSeen_;  // whose floodlights are placed (by their corner)
  bool groundFilled_ = false;  // the water's ground window, and where it was filled round
  glm::vec2 groundAt_{0};
  View view_;
  Sky sky_;
  MenuView menu_;
  bool uiRT_ = false, uiLT_ = false;
  float menuScroll_ = 0;  // in 720p layout units
  float menuLimit_ = 0;   // how far the page scrolls (0: all of it shows)
  float menuClicks_ = 0;  // the wheel, short of a row, on a page that all shows
  bool revealFocus_ = true;
  std::string scrollPage_;
  int focusAbove_ = -1, focusBelow_ = -1, menuColumn_ = 0;
  std::vector<Script::Mark> marks_;  // the maps' markers, refreshed a few times a second
  Script::Way way_;                  // the waypoint and the way there (src/ui/waypoint.ts), with the markers
  float marksAge_ = 1;
  std::vector<Script::Board> boards_;  // the departure boards near you, refreshed each second
  float boardsAge_ = 1;
  glm::mat4 viewProj_{1};
  float saveAge_ = 0;
  float lightning_ = 0;
  // the stats box, as the web game's (top left): frames a second, and where each frame's time goes (ms)
  struct Perf {
    double step = 0, town = 0, other = 0, world = 0, movers = 0, hud = 0, frame = 0;
    long draws = 0, triangles = 0;
    int n = 0;
  } perf_;
  std::string perfText_;
  int uploads_ = 0;        // units uploaded this frame
  std::chrono::steady_clock::time_point jumped_{};  // when much of the world round you was last found missing (a jump)
  int missingNear_ = 0;    // units round you not read in yet
  bool nearIn_ = false;    // and whether what's nearest has come in since
  double uploadMs_ = 0;    // and what it cost
  double sectorMs_ = 0;    // the squares of the map taken in and indexed this frame, for the hitch log
  size_t cleanUpDueAt_ = 0;  // (the script's heap clean-up, seen to have happened when this moves)
  double moversScriptMs_ = 0;  // the game's movers this frame, read from the script
  int moversAdded_ = 0;        // and how many shapes were new
  float perfAge_ = 0;  // seconds of lightning's flash left
  std::function<std::string(const std::string&)> askText_;
  std::function<void(const float*, size_t)> playVoices_;
  std::vector<std::string> pendingCommands_;
  std::string consoleOut_;  // what the last console line said back, shown a while
  float consoleFor_ = 0;
  void runConsole(const std::string& line);  // the game is saved every two seconds, as the web game's
  float uiScale_ = 1.0f;
  int screenH_ = 720;
  // the large map (D-pad up): open, how far across, where it looks (following you until panned)
  bool bigOpen_ = false, bigPanned_ = false;
  float dragFromX_ = -1, dragFromY_ = -1;  // (where a drag on the large map was last frame)
  float bigMapWidth_ = 1;  // (the large map's width on screen, pixels: a drag's metres)
  float bigMapX0_ = 0, bigMapY0_ = 0, bigMapHeight_ = 1;  // (and where it is: a double-click's spot)
  bool keyboard_ = false;  // (the keyboard and mouse used last: the large map's hint names them)
  bool cornerShown_ = true;
  // where the menu's buttons were drawn (for a mouse): each one's box, its place among the buttons, and for
  // a slider where its track runs
  struct MenuHit {
    float x, y, w, h;
    int focus;
    bool slider;
    float trackX, trackW;
  };
  std::vector<MenuHit> menuHits_;
  float pointerX_ = -1, pointerY_ = -1;  // (the pointer last frame: it focuses only when it moves)  // the corner map (N on a keyboard hides and shows it, as the web game's)
  float bigRange_ = 1800, bigX_ = 0, bigZ_ = 0;
  double townMs_ = 0;  // what the people and traffic cost (logged every 600 frames)
  double townUploadMs_ = 0;
  int townFrames_ = 0;
  double soundMs_ = 0;  // and the sound's
  int soundFrames_ = 0;
};
