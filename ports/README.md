# Native ports

The browser game in `src/` is the main version. The native ports run it where a browser can't, or
better than one does: on the desktops (macOS now; Linux builds in Docker, and Windows has a build script
but isn't checked), on a Switch (homebrew), and on an Xbox in Developer Mode later. They share as much as they can, so a fix
lands everywhere and the versions can't drift apart. They play the whole game: the same people, traffic, trains, buses,
cars, bikes, boats, aircraft, fighting, pubs, menus, God Mode, console, saves, weather, fog, disasters and sound.

**The desktop game goes further than the browser's in one way: it plays the maps as one.** Gogledd Cymru, Y Gororau and
Leicestershire are drawn, walked, flown and mapped together (see [One map](#one-map)).

## What's shared, and how

| Layer | Where | Shared by |
|---|---|---|
| The world: terrain, roads, buildings, water, places | `public/regions/<id>/`, from the pipeline, baked for the ports by `ports/bake.sh` | the web game and every port |
| The scenery `main.ts` builds (railway, platforms, lamps, clutter, bus stops, signs) | captured from a dev build in headless Chrome by `ports/capture.sh` | baked in with the world |
| The rules: everything that plays | `src/` (TypeScript), entered through `src/shared/port.ts` | the web game directly; each port runs them as one bundle (`ports/build/logic.js`) in [QuickJS](https://github.com/quickjs-ng/quickjs) |
| The look: colours, sea level, the fog's GLSL | `src/shared/look.ts`, `src/world/fog.ts` | the web game imports them; the ports read them from the bundle |
| The sounds, and which are heard when | `src/audio/` | the web game makes them as it runs; the build writes them out for the ports (`ports/core/js/sounds.ts`) |
| Mixing them | `ports/core/src/mixer.cpp` (its tests: `ports/core/test/run.sh`) | every native port |
| Loading, meshes, drawing (OpenGL ES 3.0), streaming, the HUD | `ports/core/` (C++) | every native port |
| Window, GL context, controller, audio, clock | `ports/sdl/` (SDL2) | every native port |
| Packaging | `ports/switch/`, `ports/desktop/`, `ports/xbox/` | one per platform: the only code that differs |

Wherever the port needed something that lived inline in `main.ts`, it moved into a shared module
both versions use (the traffic, the trains, the airport, the menus, God Mode, the console, the bus
service, the disasters, the explosions, the map markers, saving, the fog, the sound). The rules are
tested once, by the web game's tests (`npm test`). Adding a rule to a port means exporting it through
`src/shared/port.ts`, not rewriting it in C++. C++ only does what JavaScript can't do there: the GPU,
the files, the controller and mixing the sound.

OpenGL ES 3.0 runs on all of them: the Switch (Mesa), Linux and macOS desktops, and the Xbox and
Windows through ANGLE (ES on Direct3D).

## Layout

```
ports/
  CMakeLists.txt     one build for every target (GLM and QuickJS-ng fetched at pinned versions)
  bake.sh            the world, baked for the ports into ports/build/world/, in 16 km blocks, only those that have
                     changed (bake.py, bakeblocks.py; INCREMENTAL.md)
  capture.sh         main.ts's scenery, captured from a dev build (needs Google Chrome)
  core/src/          app.* (the game loop, the HUD), pack.* (the baked world, streamed on a thread),
                     render.* (the shader, LODs), geometry.*, body.* (the player's skin, bent by its joints),
                     looks.* (what surfaces are made of), script.* (the QuickJS host), map.*,
                     postfx.* (what you've taken does to the view), splash.*, text.*
  core/js/           the bundle's Vite config, the bake, the capture, the sound renderer
  core/third_party/  nlohmann/json, the glad GLES 3.0 loader (generated)
  sdl/               main.cpp (the shell: window, controller, the Switch's keyboard), audio.* (the mixer)
  desktop/           the desktops: native.sh builds on the machine (macOS, Windows, Linux), package.sh adds
                     the world and zips it; build.sh is the Linux build and screenshots, in Docker
  switch/            the .nro, with devkitPro's toolchain in Docker; the debugger and the sampler
  xbox/              the plan for a UWP build in Developer Mode
```

## One map

`ports/build/world/` is Gogledd Cymru's world. A `joined.json` beside its pack names the worlds joined on to it, each
with its folder and how far it's moved, in metres (always whole sectors of 4096):

```json
[{"region": "y-gororau", "dir": "../world-y-gororau/", "x": 0, "z": 0, "backdrop": false},
 {"region": "leicestershire", "dir": "../world-leicestershire/", "x": 131072, "z": 8192}]
```

- Each world is baked on its own (`ports/bake.sh --region <id>`), and they're streamed together by where you are.
- `joined.json` is written by hand, and a bake keeps it. Without it, the game plays the one world.
- `src/world/joined.ts` moves the positions in each world's files; `src/region/joins.ts` moves an old Leicestershire save
  to its place on the map. `src/region/noPlaceInEngine.test.ts` keeps the places themselves out of the engine.
- The browser joins the same worlds at the same places, but takes them from the `joins` in
  `regions/gogledd-cymru/index.ts` (`src/world/openMap.ts` loads them). `&alone` on the address opens one region by itself,
  as the bake, the captures and the native host ask for it.
- The Switch doesn't use it yet.

## Things that move and bend

The rules send the C++ side each moving shape once, and then only where its parts are. The player's body and clothes are
one skinned shape: each point comes with up to four joints and how much it follows each, and every frame only the 20
joints' matrices are sent. `core/src/body.cpp` bends it on the CPU and refills its mesh.

## Building

### The desktops

The desktop game builds natively, with the machine's own compiler (Xcode on macOS, Visual Studio's on
Windows, GCC or Clang on Linux), CMake and Node; SDL2 is built from source and linked in, so playing it needs nothing installed.
One script for every desktop:

```sh
ports/desktop/native.sh               # ports/desktop/out/package/  (Annwn.app on macOS, Annwn/ elsewhere)
ports/desktop/native.sh --gles        # the OpenGL ES flavour, for ANGLE
ports/desktop/package.sh SHARE_DIR    # captures the scenery afresh, bakes, and zips Annwn-<platform>.zip into SHARE_DIR
```

- **ANGLE on the Mac** (faster than Apple's OpenGL: `docs/desktop-bench.md`): prebuilt, Mozilla's, out of a
  pinned Firefox release. `ports/desktop/angle.sh` downloads it from Mozilla's archive, checks it against the
  SHA-256 Mozilla publishes, and takes out libEGL, libGLESv2 and the libmozglue they link against, into
  `ports/build/angle/`. Building it ourselves took about an hour of CI a time. Electron and Firefox ESR no
  longer ship it as separate libraries. With it there, `native.sh` builds the OpenGL ES app and puts ANGLE in
  `Annwn.app/Contents/Frameworks`, with its licences (`ports/desktop/licences/`); the app points SDL at it.
  Without it, the app uses OpenGL 4.1.
- **Graphics**: desktop OpenGL, core profile (4.1 on macOS, 3.3 or later elsewhere); the Switch, and the
  `--gles` flavour, use OpenGL ES 3.0. One renderer and one copy of each shader for both
  (`core/src/gl.h`, `ARDUDWY_DESKTOP_GL`).
- **Its data** sits beside the program (on macOS, in the bundle's `Contents/Resources`): the logic
  bundle, the font, the logo, the sounds, the reference views and the world. Without a world it says
  where it looked and stops.
- **Keyboard and mouse** as the web game's (`docs/controls.md`), from one table in the rules
  (`src/input/keymap.ts`): click in the game to capture the mouse, Esc frees it. The menu works with the
  mouse too (hover, click, the wheel; a slider is set where it's clicked), or the arrows, Enter and Esc.
  A controller works too.
- **The hints name what you've got**, on every desktop (macOS, Linux, Windows): with no controller
  connected, the keys (E, G, T…); with one connected, its buttons (Y, X, RB…), switching as it's plugged in
  or taken out (`ports/sdl/main.cpp` sets `keyboard` from whether one's open; the rules word each hint and
  message from it). The Switch always names its buttons. A new hint that names an input is worded both ways.
- **Saves and settings** go in the player's own app folder (macOS `~/Library/Application Support/Ardudwy/`,
  Windows `%APPDATA%\Ardudwy\`); a shot or a bench run never touches them.
- **The console**: `` ` `` or `/`, or the menu's "Command console…", asks for a line at the bottom of the
  screen (Enter runs it, Esc puts it away).
- **Graphics drivers**: anything with OpenGL 3.3 or later; one without says so in a box and stops.
- **The contact sheet**: `ports/desktop/contact.sh OUT_DIR` renders each reference view in the web game
  (headless Chrome, a dev build) and natively, and writes `OUT_DIR/index.html` with web, native and their
  difference side by side: how each phase's look is checked against the web's.
- **What's solid** is what's drawn (`src/world/obstacles.ts`). Every building and castle column is a block
  from its bottom (the ground, or an arch) to its top. `solids.bin` carries the footprints, the tops, and the
  bottoms that aren't the ground. Every deck stood on (bridges, platforms) is baked exactly in `decks.json`,
  since the floor grid's 2 m is too coarse for a footbridge 1.5 m wide. The castle is laid out from its plan
  (`src/world/castlePlan.ts`). `ports/core/js/castleSweep.test.ts` walks the baked castle (every top, the
  ground round it, its passages, stairs and bridge) and fails if a step ends in masonry. It runs with
  `npm test` once the world's baked.
- **What the surfaces are made of** (`src/world/materials.ts`): the web game's photographs and surface detail,
  baked beside the world (`looks.json`, `textures/`) and drawn natively the same way (`core/src/looks.*`).
  On by default (`ARDUDWY_LOOKS`). Buildings and streets wear scanned skins (`src/world/skins.ts`): one texture array,
  each corner of a wall or roof carrying the number of its skin. The Switch keeps a plainer look.
- **The bench**: `Annwn --bench` times the ten reference views in `ports/views.json` (1920×1080, or
  `--size`; `--retina` at the screen's own sharpness) and writes `bench.csv`. On macOS, double-click
  `bench.command` beside the app. With `ARDUDWY_HIDDEN=1` its window stays hidden, as a `--shot` run's always
  does (the frame is read from the GL back buffer, not the screen; on a Mac neither takes the focus or the Dock).
- **Pictures and films**: `--shot FILE.ppm --frames N` draws N frames, saves the last and exits; `--at X Z`, `--yaw R`,
  `--time HH:MM`, `--command LINE` and `--press` set the scene, and `ARDUDWY_FILM=FROM:EVERY` saves frames along the way.
  `--save DIR/` plays on the save in that folder.
- **Hitches**: with `ARDUDWY_HITCHES=1` any frame over 10 ms is logged with where its time went (the script, the
  town, the world and its uploads, the movers).
- **macOS 11 or later** (Apple Silicon; the bundled ANGLE runs from 10.15). **Unsigned**: the Mac app is signed ad hoc. The first time, macOS says it can't check it: open it from
  System Settings, Privacy & Security, "Open Anyway".
- **CI** builds the macOS app on every push (the `desktop` job), without the world.

### The Switch and the Linux check (Docker)

The Switch's toolchain and the Linux screenshot build run in Docker, so nothing is installed on the host
(the bake and the sounds run in the project's own Node).

```sh
ports/desktop/build.sh                                        # ports/desktop/out/ardudwy (Linux)
ports/desktop/build.sh shot 109 140 ports/desktop/out/h.png    # render a frame at world x, z to a PNG
ports/switch/build.sh                                         # ports/switch/out/ardudwy.nro
```

A shot takes these, as environment variables:

| | |
|---|---|
| `FRAMES=` | frames to run before the picture (default 240) |
| `TIME=hh:mm` | the time of day |
| `PRESS=a,b,...` | buttons, one every 4 frames: `plus a b x y up down left right rb fly`, and `gas` / `rise` held from then on |
| `CMD=`, `CMD2=` | console lines run once the game's up (`CMD="weather fog"`) |
| `SAVE=dir/` | keep a save there (otherwise nothing is kept) |

## Performance

The Switch draws what the web game draws, with distance doing the work, as BOTW-class engines do:

- **Terrain:** every terrain grid gets coarser versions (every 2nd, 4th and 8th point), made in the
  loader thread from the same vertices with the skirts kept, so tiles at different detail show no
  gaps.
- **Trees:** past 300 m they're an eight-triangle stand-in built from the tree's own canopy.
- **Fog:** whatever it hides entirely isn't drawn.
- **Moving things:** anything too far off to see is left out before it reaches the renderer.
- **People:** only the nearest 80 are stepped, drawn and walked round.
- **Whole-map jobs** (the traffic's roads, the walkers' paths, the lamps) are done a little a frame as squares of the
  map come and go, never all at once.
- **Loot:** only packets, cash and crates within 200 m are placed; the rest are hidden once.

The stats box top left gives frames a second, triangles, draw calls and each part of the frame's CPU
time, and it's logged to the card every five seconds.
