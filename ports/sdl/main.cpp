// The shell every native port shares: an SDL2 window with an OpenGL ES 3.0 context, the controller
// (and keyboard), the clock, and the App from ports/core. Platforms differ only in where the data is
// and how the app is packaged (ports/switch/, ports/desktop/, later ports/xbox/).
//
//   ardudwy [--world DIR/] [--logic FILE] [--lang en|cy] [--at X Z] [--time HH:MM] [--shot OUT.ppm [--frames N]] [--size WxH]
//           [--press plus,down,a,...]   (buttons pressed one by one, for checking the menu in a shot)
#include <SDL.h>

#include "audio.h"
#include "files.h"

#include <cmath>
#include <cstdio>
#include <cerrno>
#include <cstdlib>
#include <chrono>
#include <cstring>
#include <fstream>
#include <sstream>
#include <string>
#include <algorithm>
#include <memory>
#include <vector>
#if !defined(__SWITCH__) && !defined(_WIN32)
#include <csignal>
#endif

#include "app.h"
#include "gl.h"
#include "json.hpp"
#include "splash.h"
#include "text.h"

/** A number given on the command line (--at, --yaw, --frames): false, having said what's wrong, if it isn't one
 * (a mistyped check run tells you, rather than the app falling over). */
static bool numberArg(const char* flag, const char* text, float& out) {
  char* end = nullptr;
  const float v = std::strtof(text, &end);
  if (end == text || *end != '\0' || !std::isfinite(v)) {
    std::fprintf(stderr, "ardudwy: %s wants a number, not \"%s\"\n", flag, text);
    return false;
  }
  out = v;
  return true;
}

#ifdef __SWITCH__
#include <switch.h>
#include <sys/stat.h>
static const char* WORLD_DIR = "sdmc:/switch/ardudwy/world/";
static const char* LOGIC_FILE = "romfs:/logic.js";
static const char* LOGO_FILE = "romfs:/logo.png";
static const char* FONT_FILE = "romfs:/DejaVuSans-Bold.ttf";
static const char* SOUND_DIR = "romfs:/sounds/";
static const char* BENCH_VIEWS = "romfs:/views.json";
#else
#include <filesystem>
// A desktop's data: beside the app (its folder; on macOS, the bundle's Resources), or,
// a build in the repo, where the build leaves it. The first that's there.
static std::vector<std::string> dataPlaces(const std::string& name, const char* inRepo) {
  std::vector<std::string> out;
  if (char* base = SDL_GetBasePath()) {
    const std::string b = base;
    SDL_free(base);
    out.push_back(b + name);  // beside the program: SDL's base path is the bundle's Resources on macOS
    out.push_back(inRepo);
    // (a build still in the repo, opened from Finder or Explorer: from the root it's in)
    std::error_code no;
    for (auto at = std::filesystem::path(b); at.has_relative_path(); at = at.parent_path())
      if (std::filesystem::exists(at / inRepo, no)) {
        out.push_back((at / inRepo).generic_string());
        break;
      }
    return out;
  }
  out.push_back(inRepo);
  return out;
}
static std::string dataPath(const std::string& name, const char* inRepo) {
  for (const auto& p : dataPlaces(name, inRepo))
    if (std::filesystem::exists(filePath(p))) return p;
  return inRepo;
}
static const std::string WORLD_DIR = dataPath("world/", "ports/build/world/");  // ports/bake.sh
static const std::string LOGIC_FILE = dataPath("logic.js", "ports/build/logic.js");
static const std::string LOGO_FILE = dataPath("logo.png", "public/logo.png");
static const std::string FONT_FILE = dataPath("DejaVuSans-Bold.ttf", "ports/core/assets/DejaVuSans-Bold.ttf");
static const std::string SOUND_DIR = dataPath("sounds/", "ports/build/sounds/");  // ports/core/js/sounds.ts
static const std::string BENCH_VIEWS = dataPath("views.json", "ports/views.json");  // the reference views
#endif

namespace {

std::string readText(const std::string& path) {
  std::ifstream f(filePath(path), std::ios::binary);
  std::stringstream ss;
  ss << f.rdbuf();
  return ss.str();
}

/**
 * A face button by the label on it. SDL names them by position on an Xbox pad (A at the bottom), but a
 * Switch pad's A is on the right and B at the bottom, and X on top and Y on the left: swapped in pairs.
 */
int labelled(int button) {
#ifdef __SWITCH__
  switch (button) {
    case SDL_CONTROLLER_BUTTON_A: return SDL_CONTROLLER_BUTTON_B;
    case SDL_CONTROLLER_BUTTON_B: return SDL_CONTROLLER_BUTTON_A;
    case SDL_CONTROLLER_BUTTON_X: return SDL_CONTROLLER_BUTTON_Y;
    case SDL_CONTROLLER_BUTTON_Y: return SDL_CONTROLLER_BUTTON_X;
    default: return button;
  }
#else
  return button;
#endif
}

bool held(SDL_GameController* pad, int labelledButton) {
  return pad && SDL_GameControllerGetButton(pad, SDL_GameControllerButton(labelled(labelledButton)));
}

float axis(SDL_GameController* pad, SDL_GameControllerAxis a) {
  if (!pad) return 0;
  const float v = SDL_GameControllerGetAxis(pad, a) / 32767.0f;
  return v;  // (the dead zone is the shared settings', applied by the logic bundle)
}

#if !defined(__SWITCH__) && !defined(_WIN32)
/** Set by SIGUSR1: the running game writes its next frame to its save folder (frame.ppm, and frame.txt for where). */
volatile std::sig_atomic_t frameWanted = 0;
extern "C" void wantFrame(int) { frameWanted = 1; }
#endif

/** The frame as a binary PPM (for checking a build without a screen). */
void savePpm(const std::string& path, int w, int h) {
  std::vector<unsigned char> px(size_t(w) * h * 4);
  glReadPixels(0, 0, w, h, GL_RGBA, GL_UNSIGNED_BYTE, px.data());
  std::ofstream f(filePath(path), std::ios::binary);
  f << "P6\n" << w << " " << h << "\n255\n";
  for (int y = h - 1; y >= 0; y--)
    for (int x = 0; x < w; x++) f.write(reinterpret_cast<const char*>(&px[(size_t(y) * w + x) * 4]), 3);
}

/** A key by its KeyboardEvent.code (the web game's names, as the keymap gives them), as SDL's scancode. */
SDL_Scancode scancodeOf(const std::string& code) {
  if (code.size() == 4 && code.rfind("Key", 0) == 0) return SDL_Scancode(SDL_SCANCODE_A + (code[3] - 'A'));
  if (code.size() == 6 && code.rfind("Digit", 0) == 0) return code[5] == '0' ? SDL_SCANCODE_0 : SDL_Scancode(SDL_SCANCODE_1 + (code[5] - '1'));
  static const std::vector<std::pair<const char*, SDL_Scancode>> named = {
      {"Space", SDL_SCANCODE_SPACE}, {"Escape", SDL_SCANCODE_ESCAPE}, {"ShiftLeft", SDL_SCANCODE_LSHIFT}, {"ShiftRight", SDL_SCANCODE_RSHIFT},
      {"ArrowUp", SDL_SCANCODE_UP}, {"ArrowDown", SDL_SCANCODE_DOWN}, {"ArrowLeft", SDL_SCANCODE_LEFT}, {"ArrowRight", SDL_SCANCODE_RIGHT},
      {"Equal", SDL_SCANCODE_EQUALS}, {"Minus", SDL_SCANCODE_MINUS}, {"Backquote", SDL_SCANCODE_GRAVE}, {"Slash", SDL_SCANCODE_SLASH}, {"Enter", SDL_SCANCODE_RETURN}, {"Tab", SDL_SCANCODE_TAB}};
  for (const auto& [name, sc] : named)
    if (code == name) return sc;
  return SDL_SCANCODE_UNKNOWN;
}

/** A key bound to a controller button (the standard layout's number) or to a desktop action. */
struct KeyBinding {
  SDL_Scancode key;
  int button = -1;
  std::string does;
};

/** A button of the standard layout pressed this frame, into the input as the controller's press would. */
void pressButton(PadInput& in, int button) {
  switch (button) {
    case 0: in.a = true; break;
    case 1: in.b = true; break;
    case 2: in.x = true; break;
    case 3: in.use = true; break;
    case 5: in.rb = true; break;
    case 8: in.fly = true; break;
    case 9: in.plus = true; break;
    case 11: in.summon = true; break;
    case 12: in.up = true; break;
    case 13: in.down = true; break;
    case 14: in.left = true; break;
    case 15: in.right = true; break;
    default: break;
  }
}

/** A button of the standard layout held down, into the input as the controller's would be. */
void holdButton(PadInput& in, int button) {
  switch (button) {
    case 0: in.jump = true; break;
    case 1: in.sink = true; break;
    case 4: in.lb = true; break;
    case 10: in.run = true; break;
    default: break;
  }
}

#ifndef __SWITCH__
/**
 * The bench: at each reference view, 5 s to settle, then the frame times for 10 s, unthrottled (no vsync).
 * Writes view,width,height,frames,mean_ms,p95_ms,fps_mean,fps_p5 to `out`, one row a view. Returns 0, or 1
 * if the views can't be read.
 */
int runBench(App& app, SDL_Window* win, const std::string& viewsFile, const std::string& out) {
  const nlohmann::json views = nlohmann::json::parse(readText(viewsFile), nullptr, false);
  if (!views.is_array() || views.empty()) {
    std::fprintf(stderr, "bench: can't read the views in %s\n", viewsFile.c_str());
    return 1;
  }
  SDL_GL_SetSwapInterval(0);
  std::ofstream csv(filePath(out));
  csv << "view,width,height,frames,mean_ms,p95_ms,fps_mean,fps_p5\n";
  const double freq = double(SDL_GetPerformanceFrequency());
  for (const auto& v : views) {
    const std::string name = v.value("name", "view");
    app.benchView(v.value("x", 0.0f), v.value("z", 0.0f), v.value("yaw", 0.0f), v.value("time", "12:00"), v.value("weather", "clear"));
    std::vector<double> ms;
    Uint64 start = SDL_GetPerformanceCounter(), last = start;
    int w = 0, h = 0;
    for (;;) {
      SDL_Event e;
      while (SDL_PollEvent(&e))
        if (e.type == SDL_QUIT) return 0;
      const Uint64 now = SDL_GetPerformanceCounter();
      const double secs = double(now - start) / freq, dt = double(now - last) / freq;
      last = now;
      if (secs > 15) break;
      SDL_GL_GetDrawableSize(win, &w, &h);
      app.frame(PadInput{}, float(std::min(dt, 0.1)), w, h);
      SDL_GL_SwapWindow(win);
      if (secs > 5) ms.push_back(dt * 1000);
    }
    std::sort(ms.begin(), ms.end());
    double sum = 0;
    for (double m : ms) sum += m;
    const double mean = ms.empty() ? 0 : sum / double(ms.size());
    const double p95 = ms.empty() ? 0 : ms[std::min(ms.size() - 1, size_t(double(ms.size()) * 0.95))];
    csv << name << ',' << w << ',' << h << ',' << ms.size() << ',' << mean << ',' << p95 << ',' << (mean > 0 ? 1000 / mean : 0) << ','
        << (p95 > 0 ? 1000 / p95 : 0) << '\n';
    csv.flush();
    std::printf("bench: %s %dx%d %zu frames, mean %.2f ms (%.0f fps), 95th %.2f ms\n", name.c_str(), w, h, ms.size(), mean,
                mean > 0 ? 1000 / mean : 0, p95);
    std::printf("memory: %s %s\n", name.c_str(), app.memoryReport().c_str());
  }
  return 0;
}
#endif

}  // namespace

int main(int argc, char** argv) {
#ifdef __SWITCH__
  romfsInit();
  // everything printed goes to a log on the card (the Switch has no console), so a failure says why
  std::freopen("sdmc:/switch/ardudwy/ardudwy.log", "w", stdout);
  std::freopen("sdmc:/switch/ardudwy/ardudwy.log", "a", stderr);
  setvbuf(stdout, nullptr, _IOLBF, 0);
  setvbuf(stderr, nullptr, _IONBF, 0);
  {
    u64 total = 0, used = 0;
    svcGetInfo(&total, InfoType_TotalMemorySize, CUR_PROCESS_HANDLE, 0);
    svcGetInfo(&used, InfoType_UsedMemorySize, CUR_PROCESS_HANDLE, 0);
    const AppletType type = appletGetAppletType();
    std::printf("ardudwy: memory %llu MB (%llu used), %s\n", (unsigned long long)(total >> 20), (unsigned long long)(used >> 20),
                type == AppletType_Application || type == AppletType_SystemApplication ? "full (title)" : "applet mode: launch from a title, not the album");
  }
#endif
  AppConfig cfg;
  cfg.worldDir = WORLD_DIR;
  cfg.fontFile = FONT_FILE;
#ifdef __SWITCH__
  mkdir("sdmc:/switch/ardudwy/save", 0777);
  cfg.saveDir = "sdmc:/switch/ardudwy/save/";  // kept on the card, beside the world
  // the console's line, typed on the Switch's own keyboard
  cfg.askText = [](const std::string& header) -> std::string {
    SwkbdConfig kbd;
    char out[256] = {0};
    if (R_FAILED(swkbdCreate(&kbd, 0))) return "";
    swkbdConfigMakePresetDefault(&kbd);
    swkbdConfigSetHeaderText(&kbd, header.c_str());
    swkbdConfigSetGuideText(&kbd, "tp barmouth · give all · spawn plane · time 21:00");
    const Result rc = swkbdShow(&kbd, out, sizeof out);
    swkbdClose(&kbd);
    return R_SUCCEEDED(rc) ? std::string(out) : std::string();
  };
#endif
  std::string logic = LOGIC_FILE, shot, splashShot, presses, bench, benchOut = "bench.csv";
  bool retina = false;  // (the bench at the screen's full sharpness, not the size asked for)
  bool sizeGiven = false;
  int frames = 120, width = 1280, height = 720;
  for (int k = 1; k < argc; k++) {
    const std::string a = argv[k];
    if (a == "--version") {  // (before any window: a check a build machine without a GPU can run)
      std::printf("Annwn 0.1.0\n");
      return 0;
    }
    if (a == "--world" && k + 1 < argc) cfg.worldDir = argv[++k];
    else if (a == "--region" && k + 1 < argc) cfg.region = argv[++k];  // (its world baked by ports/bake.sh --region)
    else if (a == "--logic" && k + 1 < argc) logic = argv[++k];
    else if (a == "--lang" && k + 1 < argc) {
      cfg.lang = argv[++k];
      cfg.langGiven = true;
    } else if (a == "--save" && k + 1 < argc) cfg.saveDir = argv[++k];
    else if (a == "--command" && k + 1 < argc) cfg.commands.push_back(argv[++k]);
    else if (a == "--yaw" && k + 1 < argc) {
      if (!numberArg("--yaw", argv[++k], cfg.startYaw)) return 2;
    } else if (a == "--at" && k + 2 < argc) {
      if (!numberArg("--at", argv[++k], cfg.startX) || !numberArg("--at", argv[++k], cfg.startZ)) return 2;
    } else if (a == "--shot" && k + 1 < argc) shot = argv[++k];
    else if (a == "--frames" && k + 1 < argc) {
      float f = 0;
      if (!numberArg("--frames", argv[++k], f) || f < 1) return 2;
      frames = int(f);
    }
    else if (a == "--press" && k + 1 < argc) presses = argv[++k];
    else if (a == "--splash-shot" && k + 1 < argc) splashShot = argv[++k];
    else if (a == "--time" && k + 1 < argc) {
      int h = 0, m = 0;
      std::sscanf(argv[++k], "%d:%d", &h, &m);
      cfg.startMinutes = float(h * 60 + m);
    }
    else if (a == "--size" && k + 1 < argc) sizeGiven = std::sscanf(argv[++k], "%dx%d", &width, &height) == 2;
    else if (a == "--bench") {
      // the frame time at each reference view (ports/views.json, or the file given)
      bench = k + 1 < argc && argv[k + 1][0] != '-' ? argv[++k] : BENCH_VIEWS;
      if (!sizeGiven) width = 1920, height = 1080;  // (the web game's render cap, unless --size)
    } else if (a == "--out" && k + 1 < argc) benchOut = argv[++k];
    else if (a == "--retina") retina = true;
  }
  cfg.logicSource = readText(logic);
  if (cfg.logicSource.empty()) {
    std::fprintf(stderr, "can't read %s\n", logic.c_str());
#ifndef __SWITCH__
    if (shot.empty() && bench.empty() && std::getenv("ARDUDWY_NO_DIALOG") == nullptr)
      SDL_ShowSimpleMessageBox(SDL_MESSAGEBOX_ERROR, "Annwn", ("Annwn can't read its rules (" + logic + "): the download is incomplete.").c_str(), nullptr);
#endif
    return 1;
  }

#ifndef __SWITCH__
  // saves and settings: in the player's own app folder (macOS ~/Library/Application Support/Ardudwy, Windows
  // %APPDATA%\Ardudwy), unless --save gave somewhere; not for a check run (a shot or the bench), which
  // mustn't move where the player's game resumes
#if !defined(__SWITCH__) && !defined(_WIN32)
  std::signal(SIGUSR1, wantFrame);
#endif
  if (cfg.saveDir.empty() && shot.empty() && bench.empty())
    if (char* pref = SDL_GetPrefPath("Ardudwy", "Ardudwy")) {
      cfg.saveDir = pref;
      SDL_free(pref);
    }
#endif
  // a region's world, beside the one played
  auto worldFor = [&](const std::string& region) {
    if (region == (cfg.region.empty() ? "gogledd-cymru" : cfg.region)) return cfg.worldDir;
    std::string base = cfg.worldDir;
    while (!base.empty() && (base.back() == '/' || base.back() == '\\')) base.pop_back();
    base.resize(base.find_last_of("/\\") + 1);
    return base + (region == "gogledd-cymru" ? "world/" : "world-" + region + "/");
  };
  // a county joined on to the default world (its joined.json): played there, not as a world of its own
  auto joinedOn = [&](const std::string& region) {
    const auto joins = nlohmann::json::parse(readText(worldFor("gogledd-cymru") + "joined.json"), nullptr, false);
    if (!joins.is_array()) return false;
    return std::any_of(joins.begin(), joins.end(), [&](const nlohmann::json& j) { return j.value("region", std::string()) == region; });
  };
  // the region the game was left in (src/region/active.ts REGION_KEY, kept with the save), unless one's asked for
  if (cfg.region.empty() && cfg.worldDir == WORLD_DIR && std::isnan(cfg.startX) && !cfg.saveDir.empty()) {
    const std::string left = readText(cfg.saveDir + "ardudwy-region.json");
    if (left == "leicestershire" && !joinedOn(left)) {
      if (auto* index = openFile(worldFor(left) + "pack.json", "rb")) {
        std::fclose(index);
        cfg.worldDir = worldFor(left);
        cfg.region = left;
      }
    }
  }
#ifndef __SWITCH__
  // problems before the game starts are said in a box too (a program started from Finder or Explorer has no
  // console to read), unless it's a check run (a shot, the bench) or a build machine (ARDUDWY_NO_DIALOG)
  const bool dialogs = shot.empty() && bench.empty() && std::getenv("ARDUDWY_NO_DIALOG") == nullptr;
  // no world, no game: say where it looked
  if (!std::filesystem::exists(filePath(cfg.worldDir + "pack.json"))) {
    std::string looked;
    for (const auto& p : dataPlaces("world/", "ports/build/world/")) looked += "\n  " + p;
    if (cfg.worldDir != WORLD_DIR) looked += "\n  " + cfg.worldDir;
    const std::string said = "Annwn can't find its world (looked in:" + looked + "\n). Download the full zip from the share.";
    std::fprintf(stderr, "%s\n", said.c_str());
    if (dialogs) SDL_ShowSimpleMessageBox(SDL_MESSAGEBOX_ERROR, "Annwn", said.c_str(), nullptr);
    return 1;
  }
#endif
#if defined(__APPLE__) && !defined(ARDUDWY_DESKTOP_GL)
  // OpenGL ES through ANGLE (on Metal), inside the app (Contents/Frameworks: ports/desktop/native.sh puts
  // it there): SDL told where it is. Without it, an OpenGL ES build can't start on a Mac (it says so)
  if (char* base = SDL_GetBasePath()) {
    const std::string frameworks = std::string(base) + "../Frameworks/";
    SDL_free(base);
    if (std::filesystem::exists(frameworks + "libEGL.dylib")) {
      SDL_SetHint(SDL_HINT_OPENGL_ES_DRIVER, "1");
      setenv("SDL_VIDEO_EGL_DRIVER", (frameworks + "libEGL.dylib").c_str(), 1);
      setenv("SDL_VIDEO_GL_DRIVER", (frameworks + "libGLESv2.dylib").c_str(), 1);
    }
  }
#endif
  // Windows: sharp on a scaled screen (not stretched), and mouse look at the pointer speed set there, as a
  // browser's is (no effect elsewhere)
  SDL_SetHint(SDL_HINT_WINDOWS_DPI_AWARENESS, "permonitorv2");
#ifdef _WIN32
  SDL_SetHint(SDL_HINT_MOUSE_RELATIVE_SYSTEM_SCALE, "1");
#endif
  // a hidden check run (below) on a Mac: a background app, never brought to the front, nor in the Dock
  if (!shot.empty() || (!bench.empty() && std::getenv("ARDUDWY_HIDDEN") != nullptr)) SDL_SetHint(SDL_HINT_MAC_BACKGROUND_APP, "1");
  if (SDL_Init(SDL_INIT_VIDEO | SDL_INIT_GAMECONTROLLER) != 0) {
    std::fprintf(stderr, "SDL: %s\n", SDL_GetError());
    return 1;
  }
  // the sound (silent, not stopped, if there's no audio); a check run makes none, unless it's told where
  // (SDL_AUDIODRIVER=disk SDL_DISKAUDIOFILE=...: kept in a file, to look at)
  if (!shot.empty() || (!bench.empty() && std::getenv("ARDUDWY_HIDDEN") != nullptr)) SDL_setenv("SDL_AUDIODRIVER", "dummy", 0);
  std::unique_ptr<Audio> audio;
  if (SDL_InitSubSystem(SDL_INIT_AUDIO) == 0) audio = std::make_unique<Audio>(SOUND_DIR);
  else std::printf("sound: %s\n", SDL_GetError());
  cfg.playVoices = [&audio](const float* voices, size_t count) {
    if (audio) audio->want(voices, count);
  };
#ifdef ARDUDWY_DESKTOP_GL
  // desktop OpenGL, core profile: 4.1 on macOS (its newest, and only forward-compatible), 3.3 or later elsewhere
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_PROFILE_MASK, SDL_GL_CONTEXT_PROFILE_CORE);
#ifdef __APPLE__
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 4);
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, 1);
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_FLAGS, SDL_GL_CONTEXT_FORWARD_COMPATIBLE_FLAG);
#else
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 3);
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, 3);
#endif
#else
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_PROFILE_MASK, SDL_GL_CONTEXT_PROFILE_ES);
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 3);
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, 0);
#endif
  SDL_GL_SetAttribute(SDL_GL_DEPTH_SIZE, 24);
  SDL_GL_SetAttribute(SDL_GL_DOUBLEBUFFER, 1);
  // on a desktop, a window you can resize, maximise or make full screen, at the screen's own sharpness,
  // opening maximised; a shot keeps the size it asked for
  Uint32 windowFlags = SDL_WINDOW_OPENGL;
#ifndef __SWITCH__
  if (shot.empty() && bench.empty()) windowFlags |= SDL_WINDOW_RESIZABLE | SDL_WINDOW_ALLOW_HIGHDPI | SDL_WINDOW_MAXIMIZED;
  if (retina) windowFlags |= SDL_WINDOW_ALLOW_HIGHDPI;
  // a shot never shows its window (the frame is read from the GL back buffer, not the screen), and the bench
  // doesn't either with ARDUDWY_HIDDEN: check runs that don't take over the desktop or the keyboard's focus
  if (!shot.empty() || (!bench.empty() && std::getenv("ARDUDWY_HIDDEN") != nullptr)) windowFlags |= SDL_WINDOW_HIDDEN;
#endif
  SDL_Window* win = SDL_CreateWindow("Annwn", SDL_WINDOWPOS_CENTERED, SDL_WINDOWPOS_CENTERED, width, height, windowFlags);
  if (!win) {
    std::fprintf(stderr, "window: %s\n", SDL_GetError());
    return 1;
  }
  SDL_GLContext gl = SDL_GL_CreateContext(win);
#ifdef ARDUDWY_DESKTOP_GL
  const bool loaded = gl && gladLoadGL(reinterpret_cast<GLADloadfunc>(SDL_GL_GetProcAddress));
  const char* needs = "Annwn needs OpenGL 3.3 or later";
#else
  const bool loaded = gl && gladLoadGLES2(reinterpret_cast<GLADloadfunc>(SDL_GL_GetProcAddress));
  const char* needs = "Annwn needs OpenGL ES 3.0";
#endif
  if (!loaded) {
    // said plainly, and in a box where there's a desktop to show one (an old graphics driver, a VM)
    const char* offered = gl ? reinterpret_cast<const char*>(glGetString ? glGetString(GL_VERSION) : nullptr) : nullptr;
    const std::string said = std::string(needs) + " (this computer offers: " + (offered ? offered : "none") + "). " + SDL_GetError();
    std::fprintf(stderr, "%s\n", said.c_str());
    SDL_ShowSimpleMessageBox(SDL_MESSAGEBOX_ERROR, "Annwn", said.c_str(), win);
    return 1;
  }
  SDL_GL_SetSwapInterval(1);
#ifndef __SWITCH__
  bool chatting = false, slashPressed = false;
  std::string draft, unsent;
  std::vector<std::string> history;
  size_t historyAt = 0;
  cfg.askText = [&](const std::string&) -> std::string {
    if (const char* given = std::getenv("ARDUDWY_CONSOLE_LINE")) return given;
    chatting = true;
    draft = slashPressed ? "/" : "";
    historyAt = history.size();
    SDL_StartTextInput();
    return {};
  };
#endif
  std::printf("GL: %s / %s\n", glGetString(GL_RENDERER), glGetString(GL_VERSION));

  for (const std::string region : {"gogledd-cymru", "leicestershire"}) {
    if (auto* index = openFile(worldFor(region) + "pack.json", "rb")) {
      std::fclose(index);
      cfg.installedWorlds += region + " ";
    }
  }
  // Going to another region, or another game: the same program and window, once the App you left has let its
  // world and its QuickJS runtime go.
  for (;;) {
  std::string travelTo;  // (flown past this region's edge: the region to start once this one's closed)
  try {
    // the logo while the world loads, with the web game's bar and its line of what's going on, redrawn as
    // the start gets on (App tells us how far, and which line)
    std::unique_ptr<App> made;
    {
      Splash splash(LOGO_FILE);
      Text text(cfg.fontFile);
      bool shotTaken = false;
      Uint64 drawn = SDL_GetPerformanceCounter();
      auto drawSplash = [&](float f, const std::string& line) {
        int w = width, h = height;
        SDL_GL_GetDrawableSize(win, &w, &h);
        if (cfg.flight.scene > 0) {
          // flying between regions: still over the clouds, not back at the logo
          const Uint64 at = SDL_GetPerformanceCounter();
          App::driftCrossing(cfg.flight, float(at - drawn) / float(SDL_GetPerformanceFrequency()), float(w));
          drawn = at;
          glBindFramebuffer(GL_FRAMEBUFFER, 0);
          glViewport(0, 0, w, h);
          App::drawCrossing(text, cfg.flight, w, h);
          if (!shot.empty() && f >= 0.5f && !shotTaken) {
            savePpm(shot + ".flight.ppm", w, h);
            shotTaken = true;
          }
          SDL_GL_SwapWindow(win);
          SDL_PumpEvents();
          return;
        }
        splash.draw(w, h);
        const float sc = h / 720.0f, barW = std::min(380 * sc, w * 0.6f), top = h * 0.715f;
        text.begin(w, h);
        const char* phase = f < 0.02f ? "STARTING…" : f < 0.22f ? "READING WORLD INDEX…" :
                            f < 0.55f ? "LOADING NEARBY TERRAIN…" : f < 0.85f ? "PREPARING TRAFFIC…" :
                            f < 0.90f ? "LOADING TEXTURES…" : "PREPARING SCENERY…";
        text.write(phase, w / 2.0f, top, 13 * sc, glm::vec3(0.79f, 0.73f, 0.66f), 0.5f);
        text.rect((w - barW) / 2, top + 14 * sc, barW, 5 * sc, glm::vec3(1), 0.12f);
        text.rect((w - barW) / 2, top + 14 * sc, barW * std::clamp(f, 0.0f, 1.0f), 5 * sc, glm::vec3(0.784f, 0.063f, 0.18f));
        text.write(line, w / 2.0f, top + 44 * sc, 14 * sc, glm::vec3(0.91f, 0.86f, 0.81f), 0.5f);
        text.end();
        if (!splashShot.empty() && !shotTaken && f >= 0.5f) {
          savePpm(splashShot, w, h);
          std::printf("saved %s\n", splashShot.c_str());
          shotTaken = true;
        }
        SDL_GL_SwapWindow(win);
        SDL_PumpEvents();  // (keep the window alive while the start is busy)
      };
      for (int k = 0; k < 2; k++) drawSplash(0, "Putting the kettle on…");  // both buffers, so it shows whichever is up
      cfg.progress = drawSplash;
      made = std::make_unique<App>(cfg);
      cfg.progress = nullptr;
      cfg.flight = {};
    }
    App& app = *made;
#ifndef __SWITCH__
    if (!bench.empty()) return runBench(app, win, bench, benchOut);
#endif
    SDL_GameController* pad = nullptr;
    for (int k = 0; k < SDL_NumJoysticks() && !pad; k++)
      if (SDL_IsGameController(k)) pad = SDL_GameControllerOpen(k);
    // the keyboard, from the rules' keymap (src/input/keymap.ts): each key a controller button or an action
    std::vector<KeyBinding> keymap;
    for (const auto& k : nlohmann::json::parse(app.keymap(), nullptr, false)) {
      if (!k.is_object() || !k.contains("code")) continue;
      KeyBinding b{scancodeOf(k["code"].get<std::string>())};
      if (b.key == SDL_SCANCODE_UNKNOWN) continue;
      if (k.contains("button")) b.button = k["button"].get<int>();
      else if (k.contains("does")) b.does = k["does"].get<std::string>();
      keymap.push_back(b);
    }
    // a key going down: its button pressed, or its action (the map's zoom and the corner map are the app's)
    auto keyDown = [&keymap](PadInput& in, SDL_Scancode key) {
      for (const auto& b : keymap) {
        if (b.key != key) continue;
        if (b.button >= 0) pressButton(in, b.button);
        else if (b.does == "zoomIn") in.zoom++;
        else if (b.does == "zoomOut") in.zoom--;
        else if (b.does == "cornerMap") in.cornerMap = true;
        else in.keysPressed.push_back(b.does);
      }
      if (key == SDL_SCANCODE_ESCAPE) in.keysPressed.push_back("escape");  // (the app's: back a page, or away)
    };
    // the mouse: captured by a click in the game (it looks round, the buttons fire and aim), freed by Esc.
    // The click that captures it does nothing else (it isn't a shot) until it's let go. Not on the Switch,
    // whose touch screen SDL would otherwise pass off as a mouse.
    bool mouseHeld = SDL_GetRelativeMouseMode() == SDL_TRUE, fireDown = false, aimDown = false, captureClick = false;
    bool freeDrag = false;  // the left button held with the pointer free (the large map's drag)
#ifdef __SWITCH__
    const bool desktop = false;  // (the Switch: its controllers' buttons, always)
#else
    const bool desktop = true;  // (a desktop: the keys named with no controller connected, its buttons with one)
#endif
    float pointerX = -1, pointerY = -1;  // the pointer while the mouse is free (drawable pixels): the menu's
    auto toDrawable = [win](float x, float y, float& ox, float& oy) {  // (window points to drawable pixels)
      int ww = 1, wh = 1, dw = 1, dh = 1;
      SDL_GetWindowSize(win, &ww, &wh);
      SDL_GL_GetDrawableSize(win, &dw, &dh);
      ox = x * float(dw) / float(std::max(ww, 1));
      oy = y * float(dh) / float(std::max(wh, 1));
    };
    float mouseDX = 0, mouseDY = 0, wheelRemainder = 0;
    const bool logInput = std::getenv("ARDUDWY_LOG_INPUT") != nullptr;  // (a check: the input each frame)
    Uint64 last = SDL_GetPerformanceCounter();
    bool running = true;
    std::vector<std::string> pressList;
    for (size_t at = 0; !presses.empty() && at <= presses.size();) {
      const size_t comma = presses.find(',', at);
      pressList.push_back(presses.substr(at, comma == std::string::npos ? std::string::npos : comma - at));
      if (comma == std::string::npos) break;
      at = comma + 1;
    }
    int shotFrames = 0;
    bool gas = false;  // (scripted: the accelerator held from "gas" on)
    bool rise = false; // (scripted: A held from "rise" on, the free camera climbing, fast)
    std::vector<SDL_Scancode> scriptedHeld;  // (scripted: keys held from "hold:<code>" on)
    std::pair<int, int> scriptedPoint{0, 0};  // (scripted: where "point:x,y" last put the pointer)
    for (int frame = 0; running; frame++) {
      SDL_Event e;
      PadInput pressed;
      bool screenshot = false;
#ifndef __SWITCH__
      slashPressed = false;
      bool typing = chatting;
#endif
      const bool editingMap = app.searchingMap();
      while (SDL_PollEvent(&e)) {
        if (e.type == SDL_QUIT) running = false;
        if (e.type == SDL_CONTROLLERDEVICEADDED && !pad) pad = SDL_GameControllerOpen(e.cdevice.which);
        // unplugged (or the Joy-Cons taken off): let it go, so the next one to come is picked up
        if (e.type == SDL_CONTROLLERDEVICEREMOVED && pad && e.cdevice.which == SDL_JoystickInstanceID(SDL_GameControllerGetJoystick(pad))) {
          SDL_GameControllerClose(pad);
          pad = nullptr;
          for (int k = 0; k < SDL_NumJoysticks() && !pad; k++)
            if (SDL_IsGameController(k)) pad = SDL_GameControllerOpen(k);
        }
        if (e.type == SDL_CONTROLLERBUTTONDOWN) {
          // pressed this frame: + opens and shuts the menu, the D-pad, A and B work it
          switch (labelled(e.cbutton.button)) {
            case SDL_CONTROLLER_BUTTON_START: pressed.plus = true; break;
            case SDL_CONTROLLER_BUTTON_Y: pressed.use = true; break;
            case SDL_CONTROLLER_BUTTON_BACK: pressed.fly = true; break;
            case SDL_CONTROLLER_BUTTON_X: pressed.x = true; break;
            case SDL_CONTROLLER_BUTTON_RIGHTSHOULDER: pressed.rb = true; break;
            case SDL_CONTROLLER_BUTTON_A: pressed.a = true; break;
            case SDL_CONTROLLER_BUTTON_B: pressed.b = true; break;
            case SDL_CONTROLLER_BUTTON_DPAD_UP: pressed.up = true; break;
            case SDL_CONTROLLER_BUTTON_DPAD_DOWN: pressed.down = true; break;
            case SDL_CONTROLLER_BUTTON_DPAD_LEFT: pressed.left = true; break;
            case SDL_CONTROLLER_BUTTON_DPAD_RIGHT: pressed.right = true; break;
            case SDL_CONTROLLER_BUTTON_RIGHTSTICK: pressed.summon = true; break;  // R3: your car, as the web pad's
            default: break;
          }
        }
        if (e.type == SDL_KEYDOWN && e.key.keysym.scancode == SDL_SCANCODE_F10) {
          if (!e.key.repeat) screenshot = true;
          continue;
        }
#ifndef __SWITCH__
        if (chatting) {
          if (e.type == SDL_TEXTINPUT && draft.size() < 256) draft += e.text.text;
          if (e.type == SDL_KEYDOWN) {
            const auto key = e.key.keysym.scancode;
            if (key == SDL_SCANCODE_TAB) draft = app.completeLine(draft);
            if (key == SDL_SCANCODE_UP && historyAt > 0) {
              if (historyAt == history.size()) unsent = draft;
              draft = history[--historyAt];
            }
            if (key == SDL_SCANCODE_DOWN && historyAt < history.size()) {
              ++historyAt;
              draft = historyAt == history.size() ? unsent : history[historyAt];
            }
            if (key == SDL_SCANCODE_BACKSPACE && !draft.empty()) {
              size_t i = draft.size()-1;
              while (i && (static_cast<unsigned char>(draft[i]) & 0xc0) == 0x80) --i;
              draft.resize(i);
            }
            const bool send = key == SDL_SCANCODE_RETURN || key == SDL_SCANCODE_KP_ENTER;
            if (send || key == SDL_SCANCODE_ESCAPE || key == SDL_SCANCODE_GRAVE) {
              if (send && !draft.empty()) {
                app.submitLine(draft);
                history.push_back(draft);
                if (history.size() > 100) history.erase(history.begin());
              }
              chatting = false;
              SDL_StopTextInput();
            }
          }
          continue;
        }
        if (e.type == SDL_KEYDOWN && !e.key.repeat && e.key.keysym.scancode == SDL_SCANCODE_SLASH) slashPressed = true;
#endif
        if (editingMap && e.type == SDL_TEXTINPUT) pressed.searchText += e.text.text;
        if (editingMap && e.type == SDL_KEYDOWN) {
          switch (e.key.keysym.scancode) {
            case SDL_SCANCODE_ESCAPE: pressed.b = true; break;
            case SDL_SCANCODE_UP: pressed.up = true; break;
            case SDL_SCANCODE_DOWN: pressed.down = true; break;
            case SDL_SCANCODE_RETURN: case SDL_SCANCODE_KP_ENTER: pressed.a = true; break;
            case SDL_SCANCODE_BACKSPACE: pressed.eraseLetter = true; break;
            default: break;
          }
          continue;
        }
        if (app.bigMapOpen() && e.type == SDL_KEYDOWN && e.key.keysym.scancode == SDL_SCANCODE_SLASH) {
          pressed.findPlace = true;
          continue;
        }
        if (e.type == SDL_KEYDOWN && app.menuOpen() &&
            (e.key.keysym.scancode == SDL_SCANCODE_UP || e.key.keysym.scancode == SDL_SCANCODE_DOWN ||
             e.key.keysym.scancode == SDL_SCANCODE_LEFT || e.key.keysym.scancode == SDL_SCANCODE_RIGHT)) {
          // Physical arrows always navigate, including OS repeats, independent of game bindings.
          pressed.up |= e.key.keysym.scancode == SDL_SCANCODE_UP;
          pressed.down |= e.key.keysym.scancode == SDL_SCANCODE_DOWN;
          pressed.left |= e.key.keysym.scancode == SDL_SCANCODE_LEFT;
          pressed.right |= e.key.keysym.scancode == SDL_SCANCODE_RIGHT;
        } else if (e.type == SDL_KEYDOWN && !e.key.repeat) {
          keyDown(pressed, e.key.keysym.scancode);
          // the menu's own keys: Enter chooses and Backspace goes back (as A and B; the arrows move in it: App)
          if (e.key.keysym.scancode == SDL_SCANCODE_RETURN) pressed.a = true;
          if (e.key.keysym.scancode == SDL_SCANCODE_BACKSPACE) pressed.b = true;
          // Esc opens the menu: the pointer's freed to use it, and a click in the game takes it again
          if (e.key.keysym.scancode == SDL_SCANCODE_ESCAPE && mouseHeld) {
            SDL_SetRelativeMouseMode(SDL_FALSE);
            mouseHeld = fireDown = aimDown = captureClick = false;
          }
        }
#ifndef __SWITCH__
        const bool touch = (e.type == SDL_MOUSEBUTTONDOWN || e.type == SDL_MOUSEBUTTONUP) ? e.button.which == SDL_TOUCH_MOUSEID
                           : e.type == SDL_MOUSEMOTION ? e.motion.which == SDL_TOUCH_MOUSEID
                           : e.type == SDL_MOUSEWHEEL ? e.wheel.which == SDL_TOUCH_MOUSEID : false;
        if (!touch) {
          if (e.type == SDL_MOUSEBUTTONDOWN && !mouseHeld && (app.menuOpen() || app.bigMapOpen()) && e.button.button == SDL_BUTTON_LEFT) {
            toDrawable(float(e.button.x), float(e.button.y), pointerX, pointerY);
            pressed.click = true;  // (the menu's: it's used with the pointer free)
            if (e.button.clicks >= 2) pressed.doubleClick = true;  // (the large map's "go there", as the web game's)
          }
          if (e.type == SDL_MOUSEBUTTONDOWN && !mouseHeld && app.bigMapOpen() && e.button.button == SDL_BUTTON_RIGHT) {
            toDrawable(float(e.button.x), float(e.button.y), pointerX, pointerY);
            pressed.rightClick = true;  // (the large map's waypoint, as the web game's)
          }
          if (e.type == SDL_MOUSEBUTTONDOWN && !mouseHeld && e.button.button == SDL_BUTTON_LEFT) freeDrag = true;
          if (e.type == SDL_MOUSEBUTTONDOWN) {
            if (!mouseHeld && !app.menuOpen() && !app.bigMapOpen()) {  // (not while the menu or map's up: used with the pointer free)
              if (shot.empty()) SDL_SetRelativeMouseMode(SDL_TRUE);
              mouseHeld = captureClick = true;
            } else if (mouseHeld && e.button.button == SDL_BUTTON_LEFT) fireDown = true;
            else if (mouseHeld && e.button.button == SDL_BUTTON_RIGHT) aimDown = true;
          }
          if (e.type == SDL_MOUSEBUTTONUP) {
            if (e.button.button == SDL_BUTTON_LEFT) fireDown = freeDrag = false;
            if (e.button.button == SDL_BUTTON_RIGHT) aimDown = false;
            captureClick = false;
          }
          if (e.type == SDL_MOUSEMOTION && mouseHeld) {
            mouseDX += float(e.motion.xrel);
            mouseDY += float(e.motion.yrel);
          }
          if (e.type == SDL_MOUSEMOTION && !mouseHeld) toDrawable(float(e.motion.x), float(e.motion.y), pointerX, pointerY);
          if (e.type == SDL_MOUSEWHEEL) {
            float delta = float(e.wheel.y);
#if SDL_VERSION_ATLEAST(2, 0, 18)
            if (e.wheel.preciseY != 0) delta = e.wheel.preciseY;
#endif
            if (app.menuOpen()) {
              wheelRemainder = 0;
              pressed.menuWheel += delta;
            } else {
              if (delta * wheelRemainder < 0) wheelRemainder = 0;
              wheelRemainder += delta;
              const int clicks = int(wheelRemainder);
              pressed.wheel += clicks;
              wheelRemainder -= clicks;
            }
          }
        }
#endif
      }
      const Uint64 now = SDL_GetPerformanceCounter();
      const float dt = shot.empty() ? float(now - last) / float(SDL_GetPerformanceFrequency()) : 1 / 60.0f;
      last = now;

      PadInput in = pressed;
      // scripted presses: one every 4 frames from frame 10
      if (!presses.empty() && frame >= 10 && frame % 4 == 0 && (frame - 10) / 4 < int(pressList.size())) {
        const std::string& p = pressList[size_t((frame - 10) / 4)];
        in.plus |= p == "plus";
        in.a |= p == "a";
        in.b |= p == "b";
        in.up |= p == "up";
        in.down |= p == "down";
        in.left |= p == "left";
        in.right |= p == "right";
        in.use |= p == "y";
        in.x |= p == "x";
        in.rb |= p == "rb";
        in.summon |= p == "summon";
        in.fly |= p == "fly";
#ifndef __SWITCH__
        if (p == "key:Slash") slashPressed = true;
#endif
        if (p.rfind("key:", 0) == 0) keyDown(in, scancodeOf(p.substr(4)));  // a key, by its code: key:KeyM
        if (p.rfind("hold:", 0) == 0) scriptedHeld.push_back(scancodeOf(p.substr(5)));  // held from then on
        if (p.rfind("up:", 0) == 0) {  // a held key let go: up:KeyW
          const SDL_Scancode k = scancodeOf(p.substr(3));
          scriptedHeld.erase(std::remove(scriptedHeld.begin(), scriptedHeld.end(), k), scriptedHeld.end());
        }
        if (p.rfind("point:", 0) == 0) {  // the pointer moved to x by y (window points), as a real move: point:640x338
          SDL_Event m{};
          m.type = SDL_MOUSEMOTION;
          std::sscanf(p.c_str() + 6, "%dx%d", &m.motion.x, &m.motion.y);
          scriptedPoint = {m.motion.x, m.motion.y};
          SDL_PushEvent(&m);
        }
        if (p == "click" || p == "dblclick" || p == "release") {  // the left mouse button, through the same events as a real one
          SDL_Event m{};
          m.type = p == "release" ? SDL_MOUSEBUTTONUP : SDL_MOUSEBUTTONDOWN;
          m.button.clicks = p == "dblclick" ? 2 : 1;  // (the second press of a double-click)
          m.button.button = SDL_BUTTON_LEFT;
          m.button.which = 0;
          m.button.x = scriptedPoint.first;  // (where the scripted pointer last went)
          m.button.y = scriptedPoint.second;
          SDL_PushEvent(&m);
        }
        if (p == "wheelDown" || p == "wheelUp") in.wheel += p == "wheelDown" ? -1 : 1;
        gas |= p == "gas";
        rise |= p == "rise";
      }
      in.moveX = axis(pad, SDL_CONTROLLER_AXIS_LEFTX);
      in.moveY = axis(pad, SDL_CONTROLLER_AXIS_LEFTY);
      in.lookX = axis(pad, SDL_CONTROLLER_AXIS_RIGHTX);
      in.lookY = axis(pad, SDL_CONTROLLER_AXIS_RIGHTY);
      in.throttle = axis(pad, SDL_CONTROLLER_AXIS_TRIGGERRIGHT);
      in.brake = axis(pad, SDL_CONTROLLER_AXIS_TRIGGERLEFT);
      in.run = held(pad, SDL_CONTROLLER_BUTTON_LEFTSTICK);  // L3, as the web game's pad (B talks)
      in.jump = held(pad, SDL_CONTROLLER_BUTTON_A);
      in.sink = held(pad, SDL_CONTROLLER_BUTTON_B);
      in.lb = held(pad, SDL_CONTROLLER_BUTTON_LEFTSHOULDER);
      // the keys held: buttons as the controller's, actions for the rules to read for what you're doing
      const Uint8* keys = SDL_GetKeyboardState(nullptr);
      for (const auto& b : keymap) {
        if (editingMap) break;
        if (!keys[b.key] && std::find(scriptedHeld.begin(), scriptedHeld.end(), b.key) == scriptedHeld.end()) continue;
        if (b.button >= 0) holdButton(in, b.button);
        else if (b.does != "zoomIn" && b.does != "zoomOut" && b.does != "cornerMap") in.keysHeld.push_back(b.does);
      }
      if (mouseHeld && !captureClick) {
        if (fireDown) in.keysHeld.push_back("fire");
        if (aimDown) in.keysHeld.push_back("aim");
      }
      in.mouseDX = mouseDX;
      in.mouseDY = mouseDY;
      in.pointerX = pointerX;
      in.pointerY = pointerY;
      in.drag = freeDrag && !mouseHeld;
      // the hints name the keys with no controller connected, its buttons once one is (and again when it's gone)
      in.keyboard = desktop && !pad;
      in.away = desktop && shot.empty() && bench.empty() && !(SDL_GetWindowFlags(win) & SDL_WINDOW_INPUT_FOCUS);
      // the large map, as the menu: the mouse freed to point, drag and zoom on it (the cursor shown)
      if (app.bigMapOpen() && mouseHeld) {
        SDL_SetRelativeMouseMode(SDL_FALSE);
        mouseHeld = fireDown = aimDown = captureClick = false;
      }
      mouseDX = mouseDY = 0;
      if (logInput && (in.pointerX >= 0 || in.click)) std::printf("pointer %d: %.0f,%.0f%s\n", frame, in.pointerX, in.pointerY, in.click ? " click" : "");
      if (logInput && !in.keysHeld.empty()) {
        std::string held;
        for (const auto& k : in.keysHeld) held += " " + k;
        std::printf("input %d:%s\n", frame, held.c_str());
      }
      if (gas) in.throttle = 1;
      if (rise) in.jump = in.run = true;

      int w = width, h = height;
      SDL_GL_GetDrawableSize(win, &w, &h);
      if (w <= 0 || h <= 0) {  // minimised: nothing to draw (and no aspect to draw it at) until it's back
        cfg.playVoices(nullptr, 0);
        SDL_Delay(16);
        continue;
      }
      if (frame % 120 == 0) {  // (the display it's on now: the window can be moved to another)
        SDL_DisplayMode shown;
        if (SDL_GetCurrentDisplayMode(std::max(0, SDL_GetWindowDisplayIndex(win)), &shown) == 0 && shown.refresh_rate > 0) app.setRefresh(shown.refresh_rate);
      }
#ifndef __SWITCH__
      if (typing) {
        in = PadInput{};
        in.keyboard = true;
        fireDown = aimDown = captureClick = false;
      }
      app.chatDraft = chatting ? "> " + draft + "_" : "";
#endif
      app.frame(in, dt, w, h);
      if (screenshot) {
        const auto stamp = std::chrono::duration_cast<std::chrono::milliseconds>(
            std::chrono::system_clock::now().time_since_epoch()).count();
        const std::string path = cfg.saveDir + "Annwn-" + std::to_string(stamp) + ".ppm";
        savePpm(path, w, h);
        std::printf("framebuffer: %s\n", path.c_str());
      }
      if (app.searchingMap() != editingMap) {
        if (app.searchingMap()) SDL_StartTextInput();
        else SDL_StopTextInput();
      }
      if (app.quit()) running = false;
      if (!app.travelTo().empty()) {
        travelTo = app.travelTo();
        cfg.flight = app.crossing();
      }
      if (!app.restart().empty()) {
        travelTo = app.restart();
        cfg.flight = {};
      }
#if !defined(__SWITCH__) && !defined(_WIN32)
      if (frameWanted) {  // (kill -USR1: the frame as the player sees it, read back from the game itself)
        frameWanted = 0;
        const std::string dir = cfg.saveDir;
        savePpm(dir + "frame.ppm", w, h);
        std::ofstream(filePath(dir + "frame.txt")) << app.view().x << " " << app.view().z << " " << app.view().place << "\n";
      }
#endif
      // (a check: ARDUDWY_FILM=<frame>:<every> keeps a run of frames too, to look at something moving)
      if (static const char* film = std::getenv("ARDUDWY_FILM"); film && !shot.empty()) {
        int from = 0, every = 1;
        std::sscanf(film, "%d:%d", &from, &every);
        if (frame >= from && (frame - from) % std::max(every, 1) == 0) {
          char n[16];
          std::snprintf(n, sizeof n, ".%05d.ppm", frame);
          savePpm(shot + n, w, h);
        }
      }
      if (!shot.empty() && app.worldReady()) shotFrames++;  // (counted once the world is up)
      if (!shot.empty() && shotFrames >= frames) {
        savePpm(shot, w, h);
        std::printf("saved %s (%dx%d) at %.0f, %.0f: %s\n", shot.c_str(), w, h, app.view().x, app.view().z, app.view().place.c_str());
        running = false;
      }
      SDL_GL_SwapWindow(win);
    }
    if (pad) SDL_GameControllerClose(pad);
    cfg.playVoices(nullptr, 0);  // (off to another region: quiet while it loads)
  } catch (const std::exception& ex) {
    std::fprintf(stderr, "error: %s\n", ex.what());
    std::fflush(stdout);
#ifndef __SWITCH__
    // said in a box too, unless it's a check run (a shot or the bench): a desktop program started from Finder
    // or Explorer has nowhere else to say it
    if (shot.empty() && bench.empty()) SDL_ShowSimpleMessageBox(SDL_MESSAGEBOX_ERROR, "Annwn", (std::string("Annwn stopped: ") + ex.what()).c_str(), win);
#endif
    SDL_Quit();
    return 1;
  }
    if (travelTo.empty()) break;
    if (joinedOn(travelTo)) travelTo = "gogledd-cymru";
    {
      const std::string world = worldFor(travelTo);  // (before the region's changed: it's read there)
      cfg.worldDir = world;
      cfg.region = travelTo;
      std::printf("travel: to %s (%s)\n", travelTo.c_str(), world.c_str());
    }
    cfg.startX = cfg.startZ = cfg.startYaw = NAN;
    cfg.startMinutes = -1;
    cfg.commands.clear();
    presses.clear();
  }
  SDL_GL_DeleteContext(gl);
  SDL_DestroyWindow(win);
  SDL_Quit();
#ifdef __SWITCH__
  romfsExit();
#endif
  return 0;
}
