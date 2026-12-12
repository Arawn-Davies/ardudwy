# Ardudwy: handoff

Written 2026-12-12 22:22 GMT. State of the project for whoever picks it up
next, human or agent. `README.md` covers how to build and play; this covers
where things stand, what was decided and why, and what to do next.

## What this is

An open-world sandbox game set in Harlech, Gwynedd, in the browser, built
from open geodata. "Ardudwy" is a working title. It is an original game in
the third-person driving-sandbox genre: nothing is taken from any existing
game, and the title must not be patterned on one.

The measure of success is that someone who knows Harlech recognises it. The
design is `docs/superpowers/specs/2026-12-12-harlech-open-world-design.md`;
the plan for the first build step is in `docs/superpowers/plans/`.

## Where things stand

| Branch | Head | Remote | Contains |
|---|---|---|---|
| `main` | `ae692ed` | pushed | Terrain, roads, castle, buildings, water, vegetation, solid floor, grid-reference start view |
| `walking` | `9e1dec9` | **local only** | Everything on `main` plus walking, levels of detail, the car, solid buildings, pedestrians, road grip |
| `step-1-terrain`, `roads-and-castle`, `buildings` | merged | pushed | Merged into `main` as PRs 1–3; not deleted |

GitHub: `Arawn-Davies/ardudwy`, **private**. The working tree is clean.
This file is not committed.

`walking` has five commits on top of `main`:

```
9e1dec9 feat: pedestrians, road grip, and a 90 mph car that takes a while to get there
5390a65 fix: castle gateway, no tunnelling, sliding contact, and steadier distant roads
a892679 feat: buildings and the castle are solid on foot and in the car
d7b6717 feat: a car to drive
2761d2e feat: walk on foot, and draw only what is near and in view
```

The first four were reviewed by a fresh reviewer and its important findings
fixed in `5390a65`. **`9e1dec9` has not been reviewed.** Neither have three
commits already on `main`: vegetation, LiDAR-recovered buildings, and the
start view.

Checks at `9e1dec9`: 193 web tests (`npm test`), 135 pipeline tests,
`npx tsc --noEmit` clean, `npx vite build` succeeds, 60 fps in headless
Chrome on an Apple M1 Pro at 1920 × 1080.

## What is in the game now

- **Terrain:** 110 tiles of 256 m at 1 m resolution (2.8 × 2.56 km round
  Harlech), from Welsh Government LiDAR. Three levels of detail per tile
  (stride 2, 4, 8 at 0, 600 and 1200 m), with skirts.
- **Backdrop:** OS Terrain 50 out to ±40 km at 100 m, in 64 pieces, so
  Eryri and Llŷn are on the horizon. It is held 5 m under the detailed tiles.
- **Roads and paths:** 919 runs from OpenStreetMap, draped as ribbons.
- **Buildings:** 1,367. 1,202 are OpenStreetMap footprints raised to
  LiDAR-measured heights; 165 are recovered from LiDAR roof shapes where the
  map has none. Flat roofs.
- **Castell Harlech:** 1 m columns from the LiDAR surface model inside its
  OpenStreetMap outline. Blocky, one colour.
- **Water:** 28 reservoirs and ponds at the level of their lowest bank, with
  the terrain carved beneath. A flat placeholder sea at 0.4 m.
- **Vegetation:** 7,519 trees and 18,796 bushes inside mapped woods and
  scrub, heights from the LiDAR canopy.
- **Moving about:** fly, walk (F), drive (V brings the car, E gets in/out).
  The ground, sea, buildings and castle walls are solid.
- **Pedestrians:** 250 walking the streets and paths; solid on foot, knocked
  down by a moving car, up again after eight seconds.

## How it is put together

```
world.toml                 origin (E 258100, N 331250), bounds, tile size, backdrop size
pipeline/sources.toml      every dataset: url, sha256, licence, attribution
pipeline/data/             the OpenStreetMap snapshot (committed, ODbL)
pipeline/ardudwy_pipeline/ Python + GDAL, run only inside Docker
  fetch.py   osm.py        verified downloads; snapshot refresh (OSTN15 grid)
  terrain.py backdrop.py   tiles (with water carving) and the backdrop
  roads.py   buildings.py  roofs.py   water.py   vegetation.py   structures.py
  build.py   __main__.py   writes public/world/; commands fetch, build, coverage, refresh-osm
src/world/                 loading and geometry (world.ts is the loader)
src/player/                walker, car model, drive step, controls
src/npc/                   pedestrians
src/camera/  src/debug/    fly step, start view, on-screen readout
```

Conventions worth knowing before touching anything:

- **Coordinates:** British National Grid metres minus the origin. X east,
  Y up, **Z south**. Heading 0 faces north (−Z); positive turns left.
- **Heights on disk:** little-endian uint16, `metres = v * 0.02 − 100`.
  Tiles are 257 × 257 with shared edges.
- **`groundHeight` follows the triangles actually drawn** at stride 2, not a
  smooth blend. Things are draped on that surface.
- **Builds are deterministic.** Same inputs, byte-identical outputs; there
  are tests for it.
- **Generated output (`public/world/`) and downloads (`data/`) are
  git-ignored.** The `.gitignore` patterns are anchored (`/data/`); an
  unanchored `data/` once hid `pipeline/data/` and kept the snapshot out of
  the repo.

## Decisions that differ from the design, and why

- **LiDAR publisher is Welsh Government, not NRW.** It is the 2020–23
  national 1 m survey on DataMapWales, read as a window of one whole-Wales
  cloud-optimised GeoTIFF. Attribution uses the Open Government Licence's
  default wording because the publisher gives none. The owner has accepted
  this.
- **OpenStreetMap rather than the OS APIs** for roads and buildings. OS open
  data has no house-level footprints or paths, and OS premium data is not
  open-licensed.
- **The OpenStreetMap snapshot is committed** in British National Grid
  metres so builds do not depend on the live map. It stays under ODbL, not
  the repo's MIT licence.
- **The car is a simple kinematic model, not Rapier physics.** Bicycle
  steering, power-limited engine, grip by surface, gravity along the slope.
  It is one module (`src/player/car.ts`) and can be replaced.
- **Build order was changed at the owner's request:** roads, castle,
  buildings, vegetation, walking, driving and pedestrians all came before
  the design's ordering said. Pedestrians were a non-goal for the first
  release; the owner asked for them.
- **Buildings missing from the map are recovered from LiDAR.** The rule
  (no taller than 9 m, a quarter of standing cells on a plane, outside
  mapped woodland) was measured against Harlech's mapped houses. It keeps
  23 of 27 unmapped houses checked by eye in lower Harlech.

## Places to check after any change

The game accepts `?e=&n=&h=&heading=&pitch=` to start the camera anywhere.

- **Lower Harlech estate:** `?e=258130&n=331760&h=70&heading=40&pitch=-22`.
  OpenStreetMap has no buildings mapped here; they come from LiDAR.
- **The reservoir** (OSM way 331141224):
  `?e=258400&n=330985&h=125&heading=50&pitch=-22`. It must be drawn, sit in
  its basin, and have no false buildings beside it.
- **The castle from the south-west:** the default start view.

The owner will judge these spots first. Do not record why in this repo: it
is meant to go public, and the design forbids personal details and named
residents.

## Known problems

Left alone deliberately; none blocks play.

**Driving and walking**
- Roads are not flattened, so the car tilts with raw terrain.
- The car collides as one 1.2 m circle; nose and tail can sink into walls.
- A car abandoned at speed rolls on through buildings until it stops.
- The walker has no slope limit and can bunny-hop by holding jump.
- Pressing F while the world loads starts you at the castle.
- An invisible shelf extends about 100 m beyond the detailed area.
- Pedestrians walk through the car when it is parked, and through each other.
- The knock-down is covered by unit tests only, not staged in a browser.

**Looks**
- Flat roofs; no windows or doors; one wall colour and one roof colour.
- The figure, the pedestrians and the car are stand-in shapes.
- The ground is one green; walls, fences and hedges are not drawn.
- Plants, roads and buildings appear in whole 256 m squares at their range.
- A thin strip of sea shows round the north and east edges of the detailed
  area; the distant coastline is jagged.
- Sharp road bends pinch; four pedestrian squares are drawn as loops.

**Data and pipeline**
- 16 buildings float slightly and 5 are partly buried on steep ground.
- A building inside the castle outline is drawn as an ordinary building.
- The OS Terrain 50 link serves the latest release, so `fetch` will fail its
  checksum after the next OS update until the checksum is re-recorded.
- The castle disappears silently if its outline is remapped as a relation.
- Streams and drains are not drawn; multi-part buildings are skipped.

## What to do next

The owner's standing instruction is to keep going. In the order asked:

1. **Review `9e1dec9`** with a fresh reviewer and fix what matters. Earlier
   reviews found real faults every time.
2. **Better terrain detail:** ground colouring from mapped fields, grass and
   sand; walls, fences and hedges (about 1,470 mapped; place them only where
   mapped); pitched slate roofs; flatten the terrain under roads.
3. **Better pedestrians:** a proper figure in place of the capsule.
4. **Expand the area** so you can drive to Ynys and Talsarnau to the north
   and Llandanwg and Llanfair to the south: roughly 6 × 8.5 km, seven times
   today's area. Confirm the places from the map data first. The order:
   1. Load terrain tiles as you move instead of all up front. This must
      come first; at seven times the area the world is over 100 MB.
   2. Write roads, buildings, water and plants per tile so they stream too.
   3. Ship each tile coarse first and its full detail on approach.
   4. Speed up building measurement, which runs one footprint at a time.
   5. Widen `world.toml`, run `refresh-osm`, `fetch`, `coverage`, `build`.
   6. Check the known places and the drive between them.

   Do steps 1–3 on the current area first, where they can be tested against
   what already works.
5. **Later, from the design:** police, a proper sea and sky, weather, sound,
   Welsh place names and signs, a hand-built castle.

## Working rules the owner has set

- **Never push without an explicit go-ahead in the same message.** Commit
  locally as you go.
- **Never merge a pull request unless explicitly told to.** Do not suggest
  merging.
- **No AI attribution** in commits, PR bodies or anywhere else. Commits use
  the existing global git identity.
- **Nothing installed on the host.** Docker for the pipeline; `npm install`
  inside the project only.
- **No secrets, personal details or machine paths in the repo.**
- **Scope:** build what was asked. Report neighbouring problems; do not fix
  them unasked.
- **Test first.** Every behaviour change so far had a failing test before
  the code. Follow the existing test files for style.

## Practical notes

- **Pushing:** plain `git push` fails on the macOS keychain in a
  non-interactive shell. Use the GitHub CLI's credentials for the one
  command:
  `git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push ...`
- **Overpass is flaky.** `refresh-osm` often needs several tries.
- **Coordinate conversion needs the OSTN15 grid.** Without it latitude and
  longitude land 1.8 m out at Harlech. `refresh-osm` checks a control point
  and refuses to run without the grid.
- **Checking in a browser:** drive headless Chrome over the DevTools
  protocol with `--enable-gpu --use-angle=metal`, read the on-screen readout,
  send key events, take screenshots. In development builds
  `window.ardudwyDebug` exposes the pedestrians, their mesh and the camera.
- **Do not run `vitest --root /`.** It scans the whole disk.
- **The dev server** must be started with `--host 0.0.0.0` to be reachable
  from another machine on the network; Vite allows only one per project.
- **Rebuilding the world** takes about 30 seconds and swaps `public/world/`
  in only when complete.
