# Desktop ports, phase 1: macOS and Windows builds of today's native port

> **Status, 2026-12-25:** Done for macOS (#24), 2026-12-14. Windows has the build script but was never checked, packaged or benched. Its boxes were never ticked as the work went in.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mac and Windows builds of the native port as it is today (the Switch's look), with the web
game's full keyboard and mouse, a benchmark the owner runs, a timed answer to "OpenGL or ANGLE on the
Mac", and zips with the world on the share.

**Architecture:** One renderer, two GL front doors: OpenGL ES 3.0 (Switch, and ANGLE) and desktop OpenGL
core (4.1 on macOS, 3.3+ on Windows and the Linux Docker build), chosen at compile time by
`ARDUDWY_DESKTOP_GL`; the shaders keep one source and get their first lines from one function. SDL2 and
zlib come from FetchContent on the desktops (static, nothing to bundle). GitHub Actions builds the
programs; a script on the owner's Mac adds the world and puts the zips on the share.

**Tech Stack:** C++17, CMake 3.16+, SDL2 2.30 (static), glad 2 (GLES 3.0 and GL 4.1 core loaders),
QuickJS-ng, TypeScript (Vitest), GitHub Actions (`macos-14`, `windows-latest`), Docker for the Linux check.

**Spec:** `docs/superpowers/specs/2026-12-14-native-desktop-ports-design.md` (phase 1 of its Phases).

## Global Constraints

- Nothing installed on the owner's Mac: builds run in Docker or GitHub Actions; the Mac only runs the
  built app, `gh`, Node (the project's), and the packaging script.
- macOS: OpenGL 4.1 core, forward-compatible. Windows: OpenGL 3.3 core or later. The Switch: OpenGL
  ES 3.0, unchanged in behaviour.
- The web game's keyboard and mouse map (`docs/controls.md`), and the controller as now.
- 60 fps is measured at 1920×1080 (the web game's render cap), the full Retina size reported beside it.
- Unsigned: an ad-hoc signed `.app` (`codesign -s -`), a plain Windows folder.
- Downloads: the share, latest only, copied with `cp -X`, no `._` files left. The share's path is an
  argument, never written into the repo.
- No personal or homelab details in the repo.
- Every PR's tests: `npx tsc --noEmit`, `npm test`, `ports/desktop/build.sh`, `ports/switch/build.sh`.

## Review Focus

1. **A key the web game uses that the desktop build ignores**, or one bound twice: every key in
   `docs/controls.md` does on the desktop what it does on the web. Pinned in Task 3 (the keymap test
   reads the docs' tables).
2. **The window's size or the screen's scale changing mid-game** (dragged to a Retina screen, made
   full-screen): the picture fills the window, the HUD stays in place, mouse look keeps its speed.
   Pinned in Task 3 (resize handled from the drawable size each frame) and Task 4 (the bench sets its
   size explicitly).
3. **The app started from Finder or Explorer, not from the repo**: it finds its logic, font, sounds and
   world beside itself, and says plainly what's missing if the world isn't there. Pinned in Task 2.
4. **Mouse captured and the menu opened**: Esc frees the pointer, the menu works with the mouse
   released, and closing it captures again on the next click. Pinned in Task 3.
5. **A graphics driver that only offers OpenGL older than 3.3** (an old Windows PC, a VM): the app says
   what it needs and exits, instead of crashing. Pinned in Task 1.

---

### Task 1: The desktop OpenGL path

**Files:**
- Create: `ports/core/third_party/glad/include/glad/gl.h`, `ports/core/third_party/glad/src/gl.c`
  (glad 2, GL 4.1 core, generated in Docker: `docker run --rm -v "$PWD":/w -w /w python:3.12 sh -c "pip install glad2 && glad --api gl:core=4.1 --out-path ports/core/third_party/glad c"`)
- Modify: `ports/core/src/gl.h`, `ports/core/src/{render,map,postfx,splash,text}.cpp`,
  `ports/sdl/main.cpp:165-185`, `ports/CMakeLists.txt`, `ports/desktop/Dockerfile`, `ports/desktop/build.sh`

**Interfaces:**
- Produces: `const char* shaderHeader(bool instanced = false)` in `gl.h`: `"#version 300 es\nprecision highp float;\n"`
  on ES, `"#version 410 core\n"` on `ARDUDWY_DESKTOP_GL` (plus `#define INSTANCED 1\n` when asked).
  CMake option `ARDUDWY_DESKTOP_GL` (default ON except on the Switch).

- [ ] **Step 1:** Every shader's literal `#version 300 es` / `precision highp float;` lines are
  replaced by `shaderHeader()` joined in front (render.cpp's `parts[0]` already does this; the others
  pass two sources to `glShaderSource`).
- [ ] **Step 2:** `gl.h` includes `glad/gl.h` under `ARDUDWY_DESKTOP_GL`, else `glad/gles2.h`; CMake
  compiles `gl.c` or `gles2.c` to match and defines the macro.
- [ ] **Step 3:** `main.cpp` asks SDL for the matching context: desktop: core profile, 4.1 on macOS
  (with `SDL_GL_CONTEXT_FORWARD_COMPATIBLE_FLAG`), 3.3 elsewhere; loads with `gladLoadGL`. If the
  context or the load fails, it shows `SDL_ShowSimpleMessageBox` with "Ardudwy needs OpenGL 3.3 or
  later (this computer offers: <GL_VERSION or none>)" and exits 1 (Review Focus 5).
- [ ] **Step 4:** The Linux Docker build uses the desktop path (Mesa gives GL 4.5 core under llvmpipe):
  Dockerfile adds `libgl1-mesa-dev`; `build.sh shot` drops `SDL_VIDEO_X11_FORCE_EGL`.
- [ ] **Step 5: Verify.** `FRAMES=120 ports/desktop/build.sh shot 20 30 .superpowers/gl41.png` renders
  the castle as before (compare with a shot from `main`); `ports/switch/build.sh` still builds.
  Expected: the two shots match to the eye; no GL errors in the log.
- [ ] **Step 6: Commit** `ports/` — "Native: a desktop OpenGL path beside OpenGL ES (one shader source)".

### Task 2: Builds that run from anywhere: data paths, SDL2 and zlib, the bundles

**Files:**
- Modify: `ports/sdl/main.cpp:26-40` (the paths), `ports/CMakeLists.txt`
- Create: `ports/desktop/Info.plist`

**Interfaces:**
- Produces: `std::string dataPath(const char* name)` in `main.cpp`: the first that exists of
  `<SDL_GetBasePath()>/../Resources/<name>` (macOS `.app`), `<SDL_GetBasePath()>/<name>` (Windows
  folder), and today's repo-relative path (running from the repo). Names: `world/`, `logic.js`,
  `logo.png`, `DejaVuSans-Bold.ttf`, `sounds/`.
- Produces: the bundle layouts Task 5 and Task 6 fill:
  - macOS `Ardudwy.app/Contents/{MacOS/ardudwy, Info.plist, Resources/{logic.js, logo.png, DejaVuSans-Bold.ttf, sounds/, world/}}`
  - Windows `Ardudwy/{ardudwy.exe, logic.js, logo.png, DejaVuSans-Bold.ttf, sounds/, world/}`

- [ ] **Step 1:** On desktops (not the Switch, not Linux Docker), CMake fetches SDL2 `release-2.30.9`
  and zlib `v1.3.1` with FetchContent, static (`SDL_SHARED OFF`, `SDL_STATIC ON`); Linux keeps the
  system packages.
- [ ] **Step 2:** On Apple, `ardudwy` is a `MACOSX_BUNDLE` with `ports/desktop/Info.plist`
  (`CFBundleIdentifier` `uk.co.ardudwy.game`, `CFBundleName` Ardudwy, `LSMinimumSystemVersion` 11.0,
  `NSHighResolutionCapable` true); on Windows a `WIN32` executable (no console) with `SDL2main`.
- [ ] **Step 3:** `main.cpp` resolves every data file through `dataPath`. If `world/manifest.json`
  isn't found, it shows a message box: "Ardudwy can't find its world (looked in: <paths>). Download the
  full zip from the share." and exits 1 (Review Focus 3).
- [ ] **Step 4: Verify** in Docker: `ports/desktop/build.sh` builds; `ports/desktop/out/ardudwy` run
  from `/tmp` with no world shows the message and exits 1 (`xvfb-run` in the container; the message box
  falls back to stderr there).
- [ ] **Step 5: Commit** — "Native: find the data beside the app; static SDL2 and zlib on the desktops".

### Task 3: The web game's keyboard and mouse

**Files:**
- Create: `src/input/keymap.ts`, `src/input/keymap.test.ts`
- Modify: `ports/core/src/script.h` (PadInput), `ports/core/src/script.cpp:234-260`, `ports/sdl/main.cpp:255-340`,
  `src/shared/port.ts` (the pad it reads, look and the extra actions), `ports/core/js/vite.config.ts` if
  the bundle's entry needs the keymap exported

**Interfaces:**
- Produces: `export const KEYMAP: { code: string; does: KeyAction }[]` in `keymap.ts`, where
  `KeyAction` is a `PadInput` field name (`"use" | "fly" | "summon" | "plus" | "a" | "b" | "x" | "rb" |
  "up" | "down" | "left" | "right" | "lb" | "run" | "jump" | "sink"`) or one of the desktop's own:
  `"talk" | "reload" | "timetable" | "rudderLeft" | "rudderRight" | "slot1".."slot5" | "map" | "cornerMap"`.
  Built from `BUTTONS` in `src/input/gamepad.ts` (each button's `key` stands for that button) plus the
  keys `docs/controls.md` lists that no button has (J, R, Z, X, 1 to 5, the arrows, W A S D).
- Produces: `PadInput` gains `float mouseDX, mouseDY` (pixels since last frame), `bool fire, aim`
  (held), `int wheel` (notches), `int slot` (0 or 1 to 5), `bool talk, reload, timetable`, `float rudder`.
- Consumes: the bundle exposes `keymap()` returning `KEYMAP` as JSON; `main.cpp` reads it once at start
  and maps SDL scancodes by the web's `KeyboardEvent.code` names (`SDL_GetScancodeName` mapped through a
  small table in `main.cpp` for the names that differ: `KeyE`→`E`, `ShiftLeft`→`Left Shift`, `Digit1`→`1`…).

- [ ] **Step 1: Write the failing tests** in `keymap.test.ts`:
  - `"every key docs/controls.md names is in the keymap"`: reads `docs/controls.md`, takes every key in
    its Keyboard column (single letters, digits, Space, Shift, Esc, the arrows), and expects each in
    `KEYMAP` (Review Focus 1).
  - `"no key does two things"`: `new Set(KEYMAP.map(k => k.code)).size === KEYMAP.length`.
  - `"each button's key does what the button does"`: for every `BUTTONS[i].key`, the entry with that
    code does the button's `PadInput` field.
- [ ] **Step 2:** Run `npx vitest run src/input/keymap.test.ts`; expected FAIL (no module).
- [ ] **Step 3:** Write `keymap.ts` to the interface above; run the tests; expected PASS.
- [ ] **Step 4:** The shell: keys through the keymap; the mouse captured with
  `SDL_SetRelativeMouseMode(SDL_TRUE)` on a click in the window, `mouseDX/DY` from the relative motion,
  left button `fire`, right `aim`, the wheel `wheel`; Esc opens the menu and releases the mouse, and a
  click in the game captures it again (Review Focus 4). The drawable size is read every frame
  (`SDL_GL_GetDrawableSize`) and passed to `App::frame` (Review Focus 2).
- [ ] **Step 5:** `port.ts` turns the mouse into look as the web game does: yaw and pitch by
  `mouseDX/DY × MOUSE_SENS × settings.sensitivity` (the web game's own constant, moved to
  `src/input/gamepad.ts` and used by both), independent of the frame time; `fire`/`aim` as the triggers
  on foot; the rest as their buttons.
- [ ] **Step 6: Verify** in Docker: `PRESS=` shots with the keys (`ports/desktop/build.sh shot` with a
  key list) show the map on M, the menu on Esc, a weapon slot on 2. `npm test` passes.
- [ ] **Step 7: Commit** — "Native: the web game's keyboard and mouse, from one keymap".

### Task 4: The benchmark and the reference views

**Files:**
- Create: `ports/views.json`, `ports/desktop/bench.bat`, `ports/desktop/bench.command`
- Modify: `ports/sdl/main.cpp` (a `--bench` mode)

**Interfaces:**
- Produces: `ports/views.json`: `[{ "name": string, "x": number, "z": number, "yaw": number,
  "pitch": number, "time": "HH:MM", "weather"?: "clear"|"rain"|"fog" }]`, the ten views the spec lists
  (the castle, Penyrhwylfa, the reservoir, Harlech station, the beach, Llanbedr airfield, Porthmadog, a
  field with sheep, a street at night, rain on the A496), in world metres. Phases 2 to 6 reuse it for
  the web/native contact sheets.
- Produces: `ardudwy --bench [views.json] [--size 1920x1080] [--out bench.csv]`: for each view, 5 s to
  settle then 10 s measured; CSV columns `view,width,height,frames,mean_ms,p95_ms,fps_mean,fps_p5`.
  The window is made without `SDL_WINDOW_ALLOW_HIGHDPI` at the size given, so a Retina Mac renders the
  1920×1080 the spec measures at; `--retina` adds the flag for the full-size number beside it.

- [ ] **Step 1:** `views.json` with the ten views (positions read in the web game's dev build, as the
  checks in this repo have been: `ardudwyDebug`).
- [ ] **Step 2:** `--bench` as above; vsync off (`SDL_GL_SetSwapInterval(0)`) while measuring.
- [ ] **Step 3:** `bench.bat` / `bench.command`: run the bench next to the app and write `bench.csv`
  beside it, then open it.
- [ ] **Step 4: Verify** in Docker (software GL, so slow, but complete): `--bench ports/views.json
  --size 640x360` writes ten rows, frames > 0 in each.
- [ ] **Step 5: Commit** — "Native: a benchmark over ten reference views".

### Task 5: Mac and Windows builds in GitHub Actions

**Files:**
- Modify: `.github/workflows/ci.yml` (a `desktop` job)

**Interfaces:**
- Produces: artifacts `ardudwy-macos` (`Ardudwy.app` without `world/`, plus `bench.command`) and
  `ardudwy-windows` (the `Ardudwy` folder without `world/`, plus `bench.bat`), kept 7 days. Also
  `ardudwy-macos-gles`: the same app built with `ARDUDWY_DESKTOP_GL=OFF` (OpenGL ES, for ANGLE: Task 7).

- [ ] **Step 1:** A matrix job on `macos-14` and `windows-latest`: `npm ci`; the logic bundle
  (`npx vite build --config ports/core/js/vite.config.ts`); the sounds (`node ports/core/js/sounds.ts
  ports/build/sounds/`); `cmake -S ports -B build -DCMAKE_BUILD_TYPE=Release`; `cmake --build build
  --config Release`; the layout of Task 2 assembled from the build and `ports/build`; on macOS
  `codesign --force --deep -s - Ardudwy.app`.
- [ ] **Step 2:** A start check on macOS (the runner has a GPU): `Ardudwy.app/Contents/MacOS/ardudwy
  --world /nonexistent/` exits 1 with the world message on stderr. On Windows (no GPU): `ardudwy.exe
  --version` prints the version and exits 0 (add `--version` in `main.cpp` before SDL starts).
- [ ] **Step 3:** Upload the three artifacts.
- [ ] **Step 4: Verify:** the job passes on the PR; `gh run download` gets each artifact; the `.app`
  opens on the owner's Mac (after allowing it once) with the world copied in by hand.
- [ ] **Step 5: Commit** — "CI: Mac and Windows builds of the native port".

### Task 6: Packaging with the world, onto the share

**Files:**
- Create: `ports/desktop/package.sh`
- Modify: `ports/README.md`, `docs/building.md`

**Interfaces:**
- Consumes: the artifacts of Task 5; `ports/bake.sh`'s `ports/build/world/`.
- Produces: `ports/desktop/package.sh SHARE_DIR [RUN_ID]`: downloads the latest successful `desktop`
  run's artifacts on `main` (or `RUN_ID`) with `gh run download`; bakes the world if it's changed
  (`ports/bake.sh`); copies `world/` into each; zips `Ardudwy-macos.zip` (with `ditto -c -k
  --keepParent`, so the bundle survives) and `Ardudwy-windows.zip`; copies both to `SHARE_DIR` with
  `cp -X`, deletes older `Ardudwy-*.zip` there, deletes any `._*`, and prints each zip's size and
  SHA-256 prefix.

- [ ] **Step 1:** The script as above; it refuses to run without `SHARE_DIR`, or if `SHARE_DIR` isn't
  a directory.
- [ ] **Step 2:** Docs: how to build, package and run on Mac and Windows (allowing the unsigned app
  once), and how to run the bench.
- [ ] **Step 3: Verify** on the owner's Mac: `ports/desktop/package.sh /Volumes/Archive/harlech` (the
  path given at the command line, as here, never in the repo) leaves the two zips and no `._` files;
  the Mac zip unpacks and plays.
- [ ] **Step 4: Commit** — "Desktop: package the Mac and Windows builds with the world onto the share".

### Task 7: The Mac's graphics: OpenGL 4.1 or ANGLE on Metal, timed

**Files:**
- Create: `docs/desktop-bench.md` (the results)

**Interfaces:**
- Consumes: `ardudwy-macos` and `ardudwy-macos-gles` (Task 5), `--bench` (Task 4).

- [ ] **Step 1:** On the owner's Mac, `--bench --size 1920x1080` with the OpenGL 4.1 build, then with
  the GLES build run through ANGLE: the ANGLE libraries for this measurement only are Google Chrome's
  own (`/Applications/Google Chrome.app/Contents/Frameworks/Google Chrome Framework.framework/Libraries/`
  `libEGL.dylib` and `libGLESv2.dylib`), loaded with `SDL_HINT_OPENGL_ES_DRIVER=1` and
  `SDL_VIDEO_EGL_DRIVER` / `SDL_VIDEO_GL_DRIVER` pointing at them. Nothing is installed and nothing of
  Chrome's is shipped.
- [ ] **Step 2:** The two CSVs and the browser's frame rate at the same views (headless Chrome, as the
  repo's checks do) go into `docs/desktop-bench.md`, with the decision: OpenGL 4.1 if it holds 60 fps at
  every view (expected today, at 1.3M triangles), else ANGLE, whose shipping (a redistributable ANGLE
  build) becomes the first task of phase 2's plan.
- [ ] **Step 3:** The owner runs `bench.bat` on the Windows PC; its CSV joins the same page.
- [ ] **Step 4: Commit** — "Desktop: phase 1 timings, and OpenGL or ANGLE on the Mac".
