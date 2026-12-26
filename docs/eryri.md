# ERYRI renderer

Native builds default to ERYRI and keep any saved renderer choice. On the web, choose ERYRI in **Options → Video Settings → Rendering Engine →
ERYRI (Experimental)**. The page saves and reloads, and the game is saved on leaving. Web builds default to **Classic**. Nothing of ERYRI's is loaded or built on Classic.

The setting is saved with the other video settings (`localStorage["ardudwy-graphics"]`, `engine: "classic" | "eryri"`).
It isn't part of a preset, as the frame rate limit isn't.

## Where it came from

ERYRI was a fork of Ardudwy: one commit, `f60f31f`, on Ardudwy's `3efaee1`.
The fork changed 71 files (+1396/−225). Only its rendering was ported, and Ardudwy's side won wherever the two met.

| ERYRI change | Ported | Where |
| --- | --- | --- |
| Poly Haven scans (4K colour, 2K normal, 1K packed AO/roughness) at real size | yes | `public/textures/*`, `src/world/applyLook.ts` |
| Triplanar cliff rock on steep ground, weathering, packed occlusion | yes | `src/world/photo.ts` (options `cliff`, `packed`, `weathering`) |
| Stone field walls, hedges in leaves | yes | `src/world/world.ts` |
| Near trees in branches and leaf sprays, swaying | yes | `src/world/grove.ts` |
| Grass and flowers round the camera, swaying | yes | `src/world/meadow.ts` |
| Clouds driven by the weather, drifting | yes | `src/render/atmosphere.ts`, `src/main.ts` |
| PCF shadows with a radius, smaller normal bias; sky fill balance | yes | `src/render/atmosphere.ts` |
| Wet roads in rain | yes | `world.setRoadWetness` |
| Shaped people: lathe limbs and jacket, face, hair, shoes, hands, crowd details | yes, for the crowd. The player now has a body of their own in both renderers (`src/npc/body.ts`) | `src/npc/human.ts`, `src/npc/wardrobe.ts` |
| Tide (`tideHeight`) | no | It raises the flood level, which is world state shared by both renderers |
| Combat arm animations, police patrol, vehicle audio, cheats, missions, new weapons, flight and controls changes | no | Gameplay |
| Opening camera, start position, start time, title, README, package name | no | Branding and gameplay |
| Vite middleware serving the world from a share | no | Tooling, with the path hardcoded to one region |
| `tileExtent` | already in Ardudwy | `src/world/tileExtent.ts` |

## Architecture

- `src/render/eryri.ts`: `eryri()` is read once at start; `eryriFailed(reason)` is the fallback.
- **Classic is unchanged.** Every ERYRI path is behind `eryri()`, or a parameter that defaults to it
  (`buildHumanFigure(seed, detailed)`, `createCrowd(n, detailed)`). Classic's photo shader carries none of ERYRI's
  terms; that's tested in `photo.test.ts`.
- **Shared world.** Both renderers draw the same world, simulation, saves, coordinates, streaming, maps and
  gameplay.
- **Region-agnostic.** The scans key on the engine's looks (`ground`, `road-paved`, `wall`, `castle`, `roof`), which
  every region uses, so Leicestershire gets the same as Gogledd Cymru.
- **Native ports.** They have their own switch (Video Settings → Rendering Engine, and Texture quality (ERYRI)),
  kept in `ardudwy-native-video` and read by the C++ through `nativeVideo()` in `port.ts`. See "Natively" below.

### Fallback

ERYRI falls back to Classic, saved, with one reload, when:
- a scan fails to load;
- a shader fails to compile (this is checked before the older fallback to plain surfaces);
- graphics memory runs out (the first step down from ERYRI is back to Classic, before any preset drops).

On the next start the player is told that ERYRI couldn't start. The reason is written to the console.

## Natively

Phases 1 and 2 are ported: the switch and the scanned surfaces. Shadow maps, clouds and wet roads (phase 3), ERYRI's
geometry (walls, hedges, trees, people; phase 4) and the GPU ground cover (phase 5) aren't.

- **The bake** writes `looks-eryri.json` and the six scan sets (colour, normal, packed AO/roughness) into
  `textures/` beside the world, plus `rock_face_03` for the cliffs. `ARDUDWY_BAKE_LOOKS_ONLY=1` adds them to a world
  already baked, without touching its pack.
- **The renderer** (`render.cpp`, under `#ifdef ERYRI`) compiles its programs only when ERYRI is chosen. They add
  photo.ts's weathering, the packed AO and roughness, triplanar cliff rock on steep ground and a GGX/Schlick sun
  highlight. Classic's programs are unchanged.
- **Texture quality** reads the scans at 1, 1/2 or 1/4 size (a box downscale on load). Full size reads in about 3 s.
- **Fallback.** A world without `looks-eryri.json`, a missing scan or a shader that won't compile puts the game back on
  Classic, saved, and the player is told why.

## Settings

| Setting | Values | Presets: ultra low, low, medium, high, ultra |
| --- | --- | --- |
| Rendering Engine | Classic (Default), ERYRI (Experimental) | not part of a preset |
| Texture quality (ERYRI) | full, half, quarter | quarter, quarter, half, full, full |
| Ground cover (ERYRI) | off, standard, dense | off, off, standard, standard, dense |
| Detailed trees (ERYRI) | off, within 310 m, within 500 m | off, off, 310, 310, 500 |

The rest of the Video Settings apply to both renderers: resolution, distance, shadows (size), anti-aliasing,
night glow, sky lighting, rooms, surfaces (ERYRI always uses its scans), tree detail, direct rendering and the frame
rate limit. The ERYRI settings take effect after a reload.

### Debug figures

Add `?stats` to the URL for the overlay. Its second line shows draw calls, shaders, meshes, textures held, and the
photographs' estimated graphics memory.

## Asset licences

The six scans are CC0 (https://polyhaven.com/license). They're credited in `public/textures/README.md`:

- castle_wall_slates and asphalt_02, by Rob Tuytel;
- roof_slates_02, by Rob Tuytel;
- rock_face_03, by Dario Barresi and Rico Cilliers;
- grass_ground, by Charlotte Baglioni;
- mossy_stone_wall, by Amal Kumar.

They add about 112 MB to `public/textures`, which the web build copies. They're only fetched on ERYRI.

## Measured (headless Chrome, M1 Pro, 1920×1080, high preset, 14:00, clear)

Measured 2026-12-22, before the scanned buildings went in.

| View | Classic | ERYRI |
| --- | --- | --- |
| Harlech Castle (45 m up) | 43 fps, 6.17M tris, 1490 draws | 41 fps, 6.17M tris, 1490 draws |
| Harlech beach | 45 fps, 5.24M tris, 1501 draws | 39 fps, 5.29M tris, 1537 draws |
| Farmland, Llanbedr | 46 fps, 10.2M tris, 573 draws | 43 fps, 17.6M tris, 636 draws |
| Forest, Ganllwyd | 48 fps, 11.1M tris, 349 draws | 45 fps, 18.6M tris, 379 draws |
| Barmouth | 38 fps, 7.57M tris, 2513 draws | 35 fps, 8.69M tris, 2611 draws |

The photographs' graphics memory, estimated, is about 56 MB on Classic. On ERYRI it's about 672 MB at full texture
quality and 42 MB at a quarter.

## Not implemented

ERYRI's commit didn't have these, so they aren't here either:

- photographic materials of its own beyond the six scans. (buildings and streets have since got scanned brick, stone,
  render and roofs in both renderers: `src/world/skins.ts`);
- grass that moves in the wind beyond the near ring of tufts;
- improved ferns and hedgerows (hedges only change material);
- cinematic exposure or tone mapping (both renderers use ACES at 0.9);
- atmospheric perspective beyond the existing fog;
- better weather, rain, sunsets, ocean reflections, wet surfaces other than paved roads, or night lighting;
- better faces and clothing for the crowd beyond the shaped figure and its details.

## Known limitations

- **ERYRI is slower.** It runs 3–6 fps slower at the same view, with up to 7.5M more triangles where there are
  woods (the near trees).
- **Full texture quality is heavy.** It needs about 700 MB of graphics memory for the scans. Medium and lower
  presets load them at half size or less.
- **The near trees' bark.** It's made on first use. Made at import, it drew flat white whatever its colour, and the
  cause wasn't found.
- **The headless check doesn't cover everything.** It covered loading and shaders in both renderers, the setting
  saved and kept across reloads, and screenshots at five places; the fallback paths are covered in unit tests. It
  didn't cover clicking the menu row itself, a real GPU running out of memory, or devices other than the M1 Pro.
