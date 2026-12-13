# Native ports

The browser game in `src/` is the main version. The native ports exist to run it where a browser
can't: on a Switch (homebrew), and later on an Xbox in Developer Mode. They are built to share as much
as possible, so that a fix lands everywhere and the versions can't drift apart.

## What's shared, and how

| Layer | Where | Shared by |
|---|---|---|
| The world: terrain, roads, buildings, water, places | `public/world/`, from the pipeline | the web game and every port, as the same files |
| The rules: walking, the camera, place names, the language, going-down words | `src/` (TypeScript), entered through `src/shared/port.ts` | the web game directly; each port runs them as one bundle (`ports/build/logic.js`) in [QuickJS](https://github.com/quickjs-ng/quickjs) |
| The look: colours, sea level | `src/shared/look.ts` | the web game imports it; the ports read it from the bundle |
| Loading, meshes, drawing (OpenGL ES 3.0), streaming | `ports/core/` (C++) | every native port |
| Window, GL context, controller, clock | `ports/sdl/main.cpp` (SDL2) | every native port |
| Packaging | `ports/switch/`, `ports/desktop/`, `ports/xbox/` | one per platform: the only code that differs |

The rules are tested once, by the web game's tests (`npm test`, including `src/shared/port.test.ts`).
Adding a rule to a port means exporting it through `src/shared/port.ts`, not rewriting it in C++.
C++ only does what JavaScript can't do there: the GPU, the files and the controller.

OpenGL ES 3.0 runs on all of them: the Switch (Mesa), Linux and macOS desktops, and the Xbox and
Windows through ANGLE (ES on Direct3D).

## Layout

```
ports/
  CMakeLists.txt     one build for every target (GLM and QuickJS-ng fetched at pinned versions)
  core/src/          world.*, geometry.*, render.*, script.* (the QuickJS host), app.* (the game loop)
  core/js/           the Vite config that bundles src/shared/port.ts into ports/build/logic.js
  core/third_party/  nlohmann/json, the glad GLES 3.0 loader (generated)
  sdl/main.cpp       the SDL2 shell
  desktop/           Linux build and screenshots, in Docker
  switch/            the .nro, with devkitPro's toolchain in Docker
  xbox/              the plan for a UWP build in Developer Mode
```

## Building

Everything builds in Docker, so nothing is installed on the host.

```sh
ports/desktop/build.sh                                        # ports/desktop/out/ardudwy (Linux)
ports/desktop/build.sh shot 109 140 ports/desktop/out/h.png    # render a frame at world x, z to a PNG
ports/switch/build.sh                                         # ports/switch/out/ardudwy.nro
```

## What's there so far

- **Milestone 1:** the whole map's terrain from the coarse heights, coloured by land cover; the
  backdrop hills, the sea, lakes and roads, streamed within 2.6 km; walking (the web game's walker),
  the follow camera, the place name.
- **Milestone 2:**
  - **Buildings** come from the web game's own builders: walls with window openings, pitched slate
    roofs, glass, frames and doors.
  - **Trees and bushes** come from the web game's own plant shapes and placement, drawn instanced.
  - **The clock, the weather and the light** are the web game's own, so the sun moves, the haze
    follows the weather, and windows light up after dark.
  - **On-screen text:** place, date, time, weather and moon, in English or Welsh (DejaVu Sans Bold,
    with Latin Extended-A for ŵ and ŷ).
  - **The splash screen** with the logo, while the world loads.
- **Background building:** each square's buildings and plants are built on a thread of their own
  (`core/src/builder.*`), with a second QuickJS runtime running the same bundle. A square takes 40 to
  200 ms of JavaScript, so walking never waits on it.

**Next, in order:**
- The castle.
- People and traffic (their rules are already TypeScript).
- Cars.
- Aircraft.
- The menu and settings.
