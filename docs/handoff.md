# Ardudwy: handoff

Written 2026-12-12 22:22 GMT. State of the project for whoever picks it up
next, human or agent. `README.md` and the rest of `docs/` cover how to build and play; this covers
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

Updated 2026-12-12 23:03 GMT.

| Branch | Remote | Contains |
|---|---|---|
| `main` | pushed | Terrain, roads, castle, buildings, water, vegetation, solid floor, start view |
| `walking` | **local only** | Walking, levels of detail, the car, solid buildings, pedestrians, grip, handoff |
| `ground-detail` | **local only** | Everything on `walking`, then: land cover, combat and wanted level, trees off roads, human figures, roofs and scale, sky and shadows, walls and fences, rolling car, glass and driver, saving, interiors |

GitHub: `Arawn-Davies/ardudwy`, **private**. `ground-detail` is checked out
and clean. Nothing since `main` has been pushed.

Reviewed by a fresh reviewer, with fixes applied: everything up to `9e1dec9`
(its fixes are `64ab1ec`). **Not yet reviewed:** everything after `64ab1ec`
on `ground-detail` (combat onwards), plus vegetation, recovered buildings and
the start view on `main`.

Checks at the head of `ground-detail`: 280 web tests, 167 pipeline tests,
`npx tsc --noEmit` clean, `npx vite build` succeeds, 60 fps in headless
Chrome on an Apple M1 Pro at 1920 × 1080.

## What is in the game now

- **Terrain:** 110 tiles of 256 m at 1 m resolution round Harlech, from Welsh
  Government LiDAR, three levels of detail, coloured by land cover (fields,
  gardens, golf course, heath, woodland, marsh, sand, rock, shore).
- **Backdrop:** OS Terrain 50 out to ±40 km, so Eryri and Llŷn are on the horizon.
- **Sky and light:** physical sky, afternoon sun from the south-west, soft
  shadows within 110 m, filmic tone mapping.
- **Roads and paths:** 919 runs from OpenStreetMap.
- **Buildings:** 1,367 (165 recovered from LiDAR where the map has none),
  gabled slate roofs on rectangular ones; 975 have a front door and a
  furnished ground-floor interior.
- **Walls, fences, hedges:** 1,385, only where mapped.
- **Castell Harlech:** LiDAR columns; the inner ward is reachable on foot.
- **Water:** 28 reservoirs and ponds; a flat placeholder sea.
- **Vegetation:** about 13,800 trees and 18,200 bushes, kept off roads and paths.
- **Moving about:** fly, walk (F), drive (V, E). A 90 mph city car, with grip
  by surface, that rolls on if you bail out. Buildings and castle are solid.
- **People:** 600 human figures at 0.6 of life size walking streets and
  paths; they run or fight back; police by wanted level; you can punch or
  shoot (fists, pistol); health, wanted level, knock-outs.
- **Saving:** to the browser every two seconds; a reload puts you back.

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

The owner asked for these on 2026-12-12, in roughly this order. None is
started.

1. **Review** everything after `64ab1ec` with a fresh reviewer; earlier
   reviews found real faults every time.
2. **Interiors with storeys:** upper floors reached by stairs, sized from the
   building's height; interiors for every building, not just those with a door.
3. **Money, shops and robbery:** cash, shops selling items (food, health,
   ammunition, weapons), robbing a till raises the wanted level.
4. **Drug-taking mechanics:** items with timed effects on screen and on
   handling, sold or found; design to settle with the owner.
5. **Better wanted effects and UI:** clearer health, damage and money; a
   proper wanted display; police cars and road blocks; an Escape menu with
   settings and an About page.
6. **More area:** Llanbedr (with the airfield), Llandanwg, Llanfair; then a
   "Porthmadog" expansion with Tremadog, Ysbyty Alltwen and Penrhyndeudraeth.
   This needs the streaming work described below first.
7. **Flight from Llanbedr airfield:** a light aircraft.

Earlier plan for expanding the area, still the right order:

1. Load terrain tiles as you move instead of all up front.
2. Write roads, buildings, water and plants per tile so they stream too.
3. Ship each tile coarse first and its full detail on approach.
4. Speed up the per-building pipeline steps.
5. Widen `world.toml`, run `refresh-osm`, `fetch`, `coverage`, `build`.
6. Check the known places and the drive between them.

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

## Place names (districts)

`docker compose run --rm -e PROJ_NETWORK=ON pipeline python -m ardudwy_pipeline refresh-places`
refreshes `pipeline/data/osm-places.json` (OSM place nodes within 3 km of the
detailed tiles); `docker compose run --rm pipeline python -m ardudwy_pipeline places`
writes `public/world/places.json` from it and the named areas in the main
snapshot. Neither needs a full world rebuild.

## Servers: playing and developing apart

- **Port 5173 (for playing, http) and 5443 (https, for other devices: Edge on Windows and Xbox only
  allow controllers over https):** `node scripts/serve.mjs --port 5173` and
  `node scripts/serve.mjs --port 5443 --https .superpowers/certs` serve the built `dist/`
  (see docs/building.md for the certificate). It never reloads a player's tab. `npx vite build`
  publishes a new build; the build writes `dist/version.json`, and a running
  game checks it every minute and shows a quiet "refresh when it suits you"
  note. The game saves, so a refresh carries on where you were.
- **Port 5174 (for development and headless tests, this machine only):** `npx vite --port 5174`,
  with hot reloading. Point test scripts here, never at 5173.
