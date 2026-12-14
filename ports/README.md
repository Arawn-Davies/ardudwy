# Native ports

The browser game in `src/` is the main version. The native ports run it where a browser can't: on a
Switch (homebrew) now, and on an Xbox in Developer Mode later. They share as much as they can, so a fix
lands everywhere and the versions can't drift apart. The Switch port plays the whole game: the same
world, people, traffic, trains, buses, cars, bikes, aircraft, fighting, pubs, menus, God Mode, console,
saves, weather, fog, disasters and sound.

## What's shared, and how

| Layer | Where | Shared by |
|---|---|---|
| The world: terrain, roads, buildings, water, places | `public/world/`, from the pipeline, baked for the ports by `ports/bake.sh` | the web game and every port |
| The scenery `main.ts` builds (railway, platforms, lamps, clutter, bus stops, signs) | captured from a dev build in headless Chrome by `ports/capture.sh` | baked in with the world |
| The rules: everything that plays | `src/` (TypeScript), entered through `src/shared/port.ts` | the web game directly; each port runs them as one bundle (`ports/build/logic.js`) in [QuickJS](https://github.com/quickjs-ng/quickjs) |
| The look: colours, sea level, the fog's GLSL | `src/shared/look.ts`, `src/world/fog.ts` | the web game imports them; the ports read them from the bundle |
| The sound effects | `src/audio/synth.ts` | the web game renders them live; the build renders takes for the ports (`ports/core/js/sounds.ts`) |
| Loading, meshes, drawing (OpenGL ES 3.0), streaming, the HUD | `ports/core/` (C++) | every native port |
| Window, GL context, controller, audio, clock | `ports/sdl/` (SDL2) | every native port |
| Packaging | `ports/switch/`, `ports/desktop/`, `ports/xbox/` | one per platform: the only code that differs |

Wherever the port needed something that lived inline in `main.ts`, it moved into a shared module
both versions use (the traffic, the trains, the airport, the menus, God Mode, the console, the bus
service, the disasters, the explosions, the map markers, saving, the fog, the sound). The rules are
tested once, by the web game's tests (`npm test`). Adding a rule to a port means exporting it through
`src/shared/port.ts`, not rewriting it in C++. C++ only does what JavaScript can't do there: the GPU,
the files, the controller and the audio.

OpenGL ES 3.0 runs on all of them: the Switch (Mesa), Linux and macOS desktops, and the Xbox and
Windows through ANGLE (ES on Direct3D).

## Layout

```
ports/
  CMakeLists.txt     one build for every target (GLM and QuickJS-ng fetched at pinned versions)
  bake.sh            the world, baked for the ports into ports/build/world/ (runs only when it's changed)
  capture.sh         main.ts's scenery, captured from a dev build (needs Google Chrome)
  core/src/          app.* (the game loop, the HUD), pack.* (the baked world, streamed on a thread),
                     render.* (the shader, LODs), geometry.*, script.* (the QuickJS host), map.*,
                     postfx.* (what you've taken does to the view), splash.*, text.*
  core/js/           the bundle's Vite config, the bake, the capture, the sound renderer
  core/third_party/  nlohmann/json, the glad GLES 3.0 loader (generated)
  sdl/               main.cpp (the shell: window, controller, the Switch's keyboard), audio.* (the mixer)
  desktop/           Linux build and screenshots, in Docker
  switch/            the .nro, with devkitPro's toolchain in Docker; the debugger and the sampler
  xbox/              the plan for a UWP build in Developer Mode
```

## Building

Everything builds in Docker, so nothing is installed on the host (the bake and the sounds run in the
project's own Node).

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
- **Loot:** only packets, cash and crates within 200 m are placed; the rest are hidden once.

The stats box top left gives frames a second, triangles, draw calls and each part of the frame's CPU
time, and it's logged to the card every five seconds.
