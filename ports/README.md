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

## What's there so far (milestone 1)

- **World:** the whole map's terrain from the coarse heights, coloured by land cover; the backdrop
  hills, the sea, lakes, roads and paths, and buildings (walls and flat roofs).
- **Streaming:** what's within 2.6 km is streamed in as you go.
- **Play:** walking (the web game's walker), the follow camera, and the place name in English or
  Welsh (printed to the console for now).

**Next, in order:**
- On-screen text: the HUD and the place name.
- Pitched roofs, trees, the castle.
- People and traffic (their rules are already TypeScript).
- Cars.
- Aircraft.
- The menu.
