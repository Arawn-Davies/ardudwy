# Native macOS and Windows ports with the web game's look: design

Date: 2026-12-14. Status, 2026-12-25: the macOS game is built and is now the best version. Windows has
the build script, but it isn't in CI, checked or packaged. Current instructions are in `ports/README.md`.

## Intent

Ardudwy runs in a browser today (Chrome, Safari, Edge, Firefox), and on a Switch through the native port
(`ports/`). The owner wants installable **macOS and Windows** versions that **run better than the
browsers do** and **look like the web game**, not like the Switch build. "Better" means a steadier,
higher frame rate on the same machine, without the browser's limits (tab memory caps, throttling, the
GPU process). "Look like the web game" means that someone who plays both would recognise it as the same
picture at the same spot and time, not a plainer one.

## What exists

- **The web game** (`src/`, Three.js) is the main version: it builds its scene from the world files
  (`public/world/`) and `main.ts`. Its look comes from:
  - photo textures blended onto the ground, buildings and the castle (`world/photo.ts` `addPhoto`, by
    shader injection into MeshStandardMaterial);
  - surface detail textures (`world/surfaces.ts` `makeDetail`/`addDetail`);
  - building facades: windows, doors, frames (`world/facades.ts`);
  - land cover colours (`world/landcover.ts`);
  - the sun's soft shadows (PCF, 2048² map, 110 m round the viewer: `main.ts`);
  - sky and lighting through the day and the weather (`world/sky.ts` `lightingAt`), and fog
    (`world/fog.ts`, already shared with the ports as GLSL);
  - water (`world/water.ts`), vegetation (instanced trees and bushes: `world/vegetation.ts`), street
    lamps and floodlights at night, room interiors seen through windows (`world/interiors.ts`), signs,
    clutter, people, traffic, trains, aircraft, sheep;
  - graphics presets (`ui/graphics.ts`: ultra low to high).

  It renders about 6 to 7 million triangles at Harlech at 30 to 45 fps on the owner's M1 Pro (headless
  Chrome, high preset).
- **The native port** (`ports/`, C++17, SDL2, OpenGL ES 3.0, QuickJS) plays the whole game by running the
  same rules (`src/shared/port.ts`, bundled to `ports/build/logic.js`). It draws the world from a bake
  (`ports/bake.sh`, `ports/core/js/bake.ts`) made by the web game's own loader, plus scenery captured from
  a dev build (`ports/capture.sh`). Its renderer (`ports/core/src/render.cpp`, 316 lines) has **one
  shader**: vertex colours, a sun and sky term, fog. No textures, no shadows, no water or sky shader.
  It streams the world on a thread and draws about 1.3 million triangles at 60 fps. It builds for the
  Switch (devkitPro, Docker) and Linux (Docker, software GL, for screenshots).
- **Input on the native shell** (`ports/sdl/main.cpp`): a controller, and a few keys (WASD, arrows,
  Shift, Space, C, Q). No mouse look, and not the web game's full keyboard map.

## Goals

1. A **macOS** build (Apple Silicon first; Intel if it comes free) and a **Windows** build (x64), each a
   download that runs without installing anything else.
2. **The web game's look**: at a set of reference views, the native frame matches the web frame closely
   enough that the differences are noted as deliberate or not noticed (see Testing).
3. **Better than the browser**: at the reference views on the owner's M1 Pro, a steady 60 fps at the
   web game's high preset, where the browser manages 30 to 45. On Windows, the same on a mid-range GPU
   (a GTX 1660 / RX 6600 class card, as the yardstick).
4. **Full keyboard and mouse** as the web game has (`docs/controls.md`), and the controller, as now.
5. **One game**: the rules stay in `src/` (shared through QuickJS), the world stays one bake, and a
   change to the game lands on web, desktop and Switch alike.

## Non-goals

- Rewriting the game's rules in C++. They stay in TypeScript.
- An app-store release (Mac App Store, Microsoft Store), installers, auto-update.
- Linux as a shipped target (it stays the Docker screenshot build).
- Ray tracing, new visual features the web game doesn't have.

## Anti-goals (a failure even if it works)

- A desktop version that drifts from the web game: a different picture, or features that exist in one
  and not the other.
- Breaking or slowing the Switch build. The Switch keeps a lower quality setting of the same renderer.
- Anything installed on the owner's Mac to build it: builds run in Docker or in GitHub Actions.
- Personal or homelab details in the repo, as everywhere else in it.

## Constraints

- The repo's rules: Docker or CI for builds, nothing installed on the host; the user pushes and merges.
- macOS has OpenGL up to 4.1 (deprecated but supported, including on Apple Silicon); no OpenGL ES.
- The world bake is about 244 MB compressed; the web game streams the same data over HTTP.

## Approaches (chosen: A)

**A. Bring the native renderer up to the web look** (chosen by the owner). Extend `ports/core` until
it draws what the web game draws: the same textures and the same lighting, shadows, sky, water,
vegetation and night lights, through a small set of shaders that mirror the web game's material types.
Build macOS and Windows in GitHub Actions. Real speed (threaded streaming, instancing, detail levels,
no browser), at the cost of two renderers to keep looking alike.

B. The web game in Electron: identical look at once, little work, but it's Chromium: only modest gains.
Not wanted, not even as a stopgap.

C. Three.js on a native JavaScript engine with a native WebGL: one renderer, but in effect building a
small browser for little speed gain. Dropped.

## Design

### The look comes across in the bake, not by re-describing it in C++

The bake already runs the web game's own loader in Node to make the native world. It will now also
carry **what each surface is made of**: for every baked mesh, its material kind and parameters (the
photo set and scale, the detail kind and strength, the facade layout, the colour, roughness,
transparency), and the textures themselves (the photo sets in `public/textures/`, the generated detail
and facade textures, written as files). The native renderer then has **one shader per material kind
the web game uses**, not one per object:

| Material kind (web) | Native shader |
|---|---|
| Lit, vertex or flat colour (MeshStandardMaterial) | lit: sun, sky, ambient, fog (today's, plus shadows) |
| Photo-textured (addPhoto: ground from above, buildings and castle on all sides) | lit + triplanar photo blend, as `photo.ts` injects it |
| Surface detail (addDetail) | lit + detail term, as `surfaces.ts` |
| Facades (windows, doors) | lit + facade texture atlas |
| Water | water: its colour, the sky's reflection, the shore |
| Unlit (signs, boards, glows) | basic: texture or colour, fog |
| Instanced (vegetation, people, sheep, clutter) | the above, with per-instance transforms |

The GLSL is written once for the ports in `ports/core/` and checked against the web game's shader
chunks (Three's `meshphysical`/`meshstandard` paths, and the injections in `photo.ts` and
`surfaces.ts`), so the two compute the same light. Where the web game generates a shader term at run
time (the fog already works this way), it moves into `src/shared/look.ts` or a `.glsl` beside it,
used by both.

### Lighting, shadows, sky, water, night

- **Lighting** comes from `lightingAt` (shared): sun direction and colour, sky and ambient, exposure,
  per time of day and weather. The native renderer already takes these each frame.
- **Shadows**: a sun shadow map as the web game's (2048², 110 m round the viewer, PCF filtering), and
  cascades if the reference views show it needs them for the same reach at 60 fps.
- **Sky**: the web game's sky colours and sun disc, from the same `lightingAt`.
- **Water**: the web game's water material, from the baked water meshes.
- **Night**: street lamps and floodlights as the web game does them (lit pools and glows), the windows
  lit from the interiors.
- **Colour**: sRGB output and the web game's tone mapping and exposure, so the same light gives the
  same picture.

### Quality presets

The web game's presets (ultra low to high) are shared and drive the native renderer too: texture
resolution, shadow size and reach, draw distance, vegetation density, interiors. Desktop starts on
high; the Switch keeps its current, lighter setting.

### Platforms and builds

- **Graphics API**: desktop OpenGL core profile (4.1 on macOS, 3.3 or later on Windows) through SDL2.
  The shaders are written for GLSL ES 3.00 and get a small header for the desktop (the version line,
  precision qualifiers dropped), so one source serves the Switch (GLES 3) and the desktops. ANGLE is
  the fallback on Windows if a driver misbehaves, not the default.
- **macOS**: a `.app` bundle (arm64; universal if Intel comes free), the world inside it, ad-hoc
  signed. Built on GitHub Actions' macOS runners.
- **Windows**: a folder with `ardudwy.exe`, SDL2, and the world, zipped. Built on GitHub Actions'
  Windows runners (MSVC; QuickJS-ng builds with it).
- **CI**: a workflow builds both programs on demand and on merges to `main` (small artifacts, no
  world); a script on the owner's Mac packages them with the world onto the share (see the decisions).

### Input

The native shell takes the web game's full keyboard map (`docs/controls.md`) and mouse: mouse look
with the pointer captured, click to fire, right button to aim, the wheel for the weapon wheel, Esc for
the menu. The controller works as now. The keymap is read from one shared table, as the controller's
already is (`src/input/gamepad.ts`), so keyboard changes land in both.

### Testing

- **Reference views**: a fixed set of about ten spots, times and weathers (the castle, Penyrhwylfa,
  the reservoir, Harlech station, the beach, Llanbedr airfield, Porthmadog, a field with sheep, a
  street at night, rain on the A496). A script renders each in the web game (headless Chrome, as
  `ports/core/js/chrome.mjs` does now) and in the native build (`--at`, `--shot`, as now), and lays them
  side by side with a difference image. Each material kind lands with its views checked.
- **Speed**: the native build's frame time at each view, logged, against the browser's.
- **The game**: its rules are tested once, by `npm test`, as now. The native build runs a scripted
  play-through (it already can: `--press`, `--command`).

### Phases

1. **Desktop builds of today's native port** (the Switch look) for macOS and Windows in CI, with
   keyboard and mouse. Proves the toolchain, packaging and input before any rendering work.
2. **Materials in the bake** and the photo-textured, detail and facade shaders.
3. **Shadows, sky, colour and tone mapping.**
4. **Water, vegetation, night lighting, interiors, signs.**
5. **Presets and the Switch**: the Switch on its lighter setting of the new renderer, checked.
6. **Speed pass** to the 60 fps target at every reference view; release zips.

Each phase is its own PR, playable at its end.

## Calls made in review (the builder's, checkable by the owner)

- **Look against speed.** The native build may keep its distance cuts (coarser terrain far off, tree
  stand-ins past 300 m, the nearest people only, fog culling) wherever the side-by-side views show no
  noticeable difference; where a cut shows, the look wins and the speed comes from elsewhere.
- **Where 60 fps is measured.** At the web game's own render size (capped at 1920 by 1080, its high
  preset: 4x MSAA, bloom, sky-environment lighting), so the comparison is like for like; the native
  build's frame rate at the Mac's full Retina size is reported beside it, not held to 60.
- **Metal on the Mac.** If OpenGL 4.1 on Apple Silicon can't hold the target, the Mac build moves to
  ANGLE's Metal backend (which keeps the GLES 3.0 shaders and loader as they are). Phase 1 includes a
  short spike timing both on the reference views.
- **Who signs off the look.** Each phase's PR carries a contact sheet: every reference view, web and
  native side by side with the difference image. The owner sees it when reviewing the PR; no separate
  checkpoint.
- **The photo materials in the bake.** `photos()` in `src/world/world.ts` is false under Node, so the
  bake carries no photo materials today: phase 2 makes the bake record them.

## Left to the builder

- The shader code, and how the material table is encoded in the bake.
- Cascaded shadows or not, so long as the reach and the frame rate are met.
- The reference-view script's form, and the difference measure.
- How the shell's keymap table is shared with the web game.
- Whether Intel Macs come in phase 1 or later.

## The owner's decisions (2026-12-14)

- **World and downloads.** GitHub Actions builds the programs only (no world: it isn't in the repo).
  A script on the owner's Mac adds the baked world, as the Switch build does, and puts the Mac and
  Windows zips on the share, the latest only (the share's rule: older ones deleted, copied without
  macOS metadata). Nothing large is stored on GitHub.
- **Windows speed.** The owner has a Windows PC to test on: the plan includes a timing tool they run,
  reporting the frame time at each reference view. GitHub's Windows runners only build it and check it
  starts.
- **Signing.** Unsigned (ad-hoc on the Mac). macOS asks to allow it once in Settings, Windows shows
  SmartScreen once.
- **No Electron stopgap.** Native only.
