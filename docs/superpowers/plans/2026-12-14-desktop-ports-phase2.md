# Desktop ports, phase 2: ANGLE on the Mac, and the web game's materials

> **Status, 2026-12-25:** Done (#25), 2026-12-15. Its boxes were never ticked as the work went in.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Mac game runs on ANGLE (Metal) shipped inside the app, and its ground, roads, walls, roofs,
castle, vegetation and windows wear the web game's materials: the same photographs, surface detail and glass.

**Architecture:** The web game's materials become one shared table (`src/world/materials.ts`): each look's
photo set and settings, its detail texture and strength. `world.ts` builds its Three.js materials from it;
the bake tags every mesh with its look and writes the textures beside the world; the native renderer has one
shader per kind (photo + detail, triplanar by world position as `photo.ts` and `surfaces.ts` inject them),
reading the same table from the bake. ANGLE is built once in GitHub Actions at a pinned commit and bundled
into `Ardudwy.app/Contents/Frameworks`.

**Tech Stack:** C++17, OpenGL ES 3.0 (ANGLE on Metal; the Switch's Mesa), stb_image, TypeScript (Vitest),
GitHub Actions (`macos-latest`), ANGLE (Chromium's, built with its own `gn`/`ninja` in CI).

**Spec:** `docs/superpowers/specs/2026-12-14-native-desktop-ports-design.md` (phase 2), and
`docs/desktop-bench.md` (the decision: ANGLE on Metal for the Mac).

## Global Constraints

- Nothing installed on the owner's Mac. ANGLE is built in CI (its toolchain lives on the runner only); the
  Mac downloads the built libraries with `gh`.
- One renderer, one copy of each shader: OpenGL ES 3.0 shaders for ANGLE and the Switch; the desktop-GL
  flavour stays buildable (`ARDUDWY_DESKTOP_GL`) for Windows and Linux.
- The look is checked against the web game at the ten reference views (`ports/views.json`): each PR carries
  a contact sheet (web, native, difference), as the spec says.
- The Switch keeps its look and frame rate: the new materials are a quality setting it can turn down
  (phase 5 wires the presets; here, the Switch build defaults to today's plain look).
- Platform-neutral code and docs (desktop vs Switch); Windows shares everything but the ANGLE bundling.
- Nothing personal or homelab-specific in the repo.

## Review Focus

1. **A texture missing from the bake** (a renamed photo set, an old world): the surface draws in its plain
   colour, not black or a crash. Pinned in Task 4.
2. **ANGLE missing or failing to start** (a build packaged without it, an old Mac): the app falls back to
   desktop OpenGL and says so in the log. Pinned in Task 1.
3. **Repeats seen up close and far off**: the photos fade to plain with distance as the web's do, not tiling
   to the horizon. Pinned in Task 4 (the fade is part of the ported shader, checked in the contact sheet).
4. **The Switch slowing down or changing look**: it builds and benches as before. Pinned in Task 5.
5. **The web game changing**: moving its settings into a table must leave its picture as it is. Pinned in
   Task 2 (the web's contact-sheet frames before and after match).

---

### Task 1: ANGLE built in CI and bundled into the Mac app

**Files:** Create `.github/workflows/angle.yml`, `ports/desktop/angle.sh`; modify `ports/desktop/native.sh`,
`ports/CMakeLists.txt`, `ports/sdl/main.cpp`, `docs/desktop-bench.md`, `ports/README.md`.

**Interfaces:**
- Produces: workflow `angle` (manual, `workflow_dispatch`, input `commit`): builds ANGLE's `libEGL.dylib`
  and `libGLESv2.dylib` (Metal backend, arm64, release, `is_component_build=false`) at the pinned commit
  and uploads artifact `angle-macos-arm64` (kept 90 days).
- Produces: `ports/desktop/angle.sh`: downloads the latest `angle-macos-arm64` artifact into
  `ports/build/angle/` (skips when present and the same commit).
- Produces: on macOS, `native.sh` builds the OpenGL ES flavour and copies `ports/build/angle/*.dylib` into
  `Ardudwy.app/Contents/Frameworks/`; `main.cpp` sets `SDL_HINT_OPENGL_ES_DRIVER`, `SDL_HINT_EGL_LIBRARY`
  and `SDL_HINT_OPENGL_LIBRARY` to those before SDL starts; if ANGLE won't start, it retries with desktop
  OpenGL (only in a build that has both: `ARDUDWY_DESKTOP_GL_FALLBACK`), logging which it got.

- [ ] Steps: the workflow (depot_tools on the runner, `gn gen` with the args above, `ninja -C out libEGL
  libGLESv2`); run it once; `angle.sh`; bundling and the hints; the fallback; bench both views again with
  the shipped ANGLE and update `docs/desktop-bench.md`; verify the zip runs on a Mac with no Firefox
  libraries on the path (`otool -L` shows `@rpath` into the bundle only).

### Task 2: The materials as one shared table

**Files:** Create `src/world/materials.ts`, `src/world/materials.test.ts`; modify `src/world/world.ts`,
`src/world/vegetation.ts`.

**Interfaces:**
- Produces: `export type Look = "ground" | "ground-covered" | "road-paved" | "road-unpaved" | "wall" | "roof"
  | "castle" | "leaves" | "glass" | "plain"` and `export const LOOKS: Record<Look, { photo?: { set: string;
  metres: number; from: "above" | "all sides"; colour: "photo" | "brightness"; wash: number; relief: number;
  gain: number }; detail?: { kind: Detail; metres: number; strength: number; from: "above" | "all sides" } }>`
  with today's values from `world.ts` and `vegetation.ts` exactly.
- Produces: every material `world.ts` makes gets `material.name = <its Look>` (the bake reads it).

- [ ] Steps: tests that each look's values equal today's (copied from the calls); move the calls onto the
  table; web contact-sheet frames before and after are identical (Review Focus 5).

### Task 3: The bake carries the looks and the textures

**Files:** Modify `ports/core/js/bake.ts`; create `ports/core/js/bakeTextures.ts`.

**Interfaces:**
- Produces: each mesh entry in `pack.json` gains `"look": Look` (from `material.name`, else `"plain"`).
- Produces: `world/textures/<set>/{color,normal,roughness}.jpg` copied from `public/textures/`, and
  `world/textures/detail-<kind>.rgba` (256×256 RGBA, from `makeDetail`), plus `world/looks.json` (the
  `LOOKS` table as the native renderer reads it).

- [ ] Steps: a test that a small baked scene's entries carry their looks; the bake run; `pack.json` shows
  looks on the terrain, roads, buildings and castle; textures present.

### Task 4: The native renderer draws the looks

**Files:** Create `ports/core/src/textures.{h,cpp}`, `ports/core/src/looks.{h,cpp}`; modify
`ports/core/src/render.{h,cpp}`, `ports/core/src/pack.{h,cpp}`.

**Interfaces:**
- Produces: `Textures::load(worldDir)` (stb_image, mipmapped, repeat, anisotropic where offered);
  `LookTable` from `looks.json`; the renderer's lit shader gains the triplanar photo and detail terms ported
  from the GLSL `photo.ts` and `surfaces.ts` inject (same blend, wash, gain, relief and distance fade), chosen
  per mesh by its look, compiled as variants (`#define PHOTO`, `#define DETAIL`, `#define FROM_ABOVE`).
- Missing texture or table: the mesh draws plain (Review Focus 1).

- [ ] Steps: port the GLSL; variants; textures bound per look; contact sheet at the ten views against the
  web; the castle, a terrace of houses and a paved street checked up close; the fade checked far off.

### Task 5: The contact sheet, and the Switch

**Files:** Create `ports/desktop/contact.sh`, `ports/core/js/contact.mjs`; modify `ports/README.md`.

**Interfaces:**
- Produces: `ports/desktop/contact.sh OUT_DIR`: each reference view rendered in the web game (headless
  Chrome, its dev build) and natively (`--at`, `--yaw`, `--time`, the weather), at 1280×720, and an HTML
  page with web, native and their difference side by side.
- The Switch build keeps the plain look (the looks off unless `ARDUDWY_LOOKS` is on), and its bench is
  unchanged.

- [ ] Steps: the script; this PR's sheet; the Switch built and its shots unchanged.
