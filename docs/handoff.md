# Ardudwy: handoff

Written 2026-12-12; brought up to date 2026-12-14. State of the project for whoever picks it up
next, human or agent. `README.md` and the rest of `docs/` cover how to build and play; this covers
where things stand, what was decided and why, and what to do next.

## What this is

An open-world sandbox game set on the Ardudwy coast of Gwynedd (Tal-y-bont, Llanbedr, Harlech, over Pont
Briwet to Portmeirion, Porthmadog and Tremadog), in the browser, built from open geodata, with a native homebrew port for the
Switch. It is an original game in the third-person driving-sandbox genre: nothing is taken from any
existing game, and the title must not be patterned on one.

The measure of success is that someone who knows Harlech recognises it. The
design is `docs/superpowers/specs/2026-12-12-harlech-open-world-design.md`;
the plan for the first build step is in `docs/superpowers/plans/`.

## Where things stand

- **GitHub:** `Arawn-Davies/ardudwy`, **public**. `main` is protected by a ruleset: changes go
  through pull requests, and CI (the web game's tests and build, the pipeline's tests, and the
  Switch `.nro`) runs on each.
- **Everything is merged:** the last was #18, the docs catch-up.
- **Checks at the head of `main`:** 617 web tests, `npx tsc --noEmit` clean, `npx vite build`
  succeeds; the Switch port builds, and the desktop build renders.

## What is in the game now

See `README.md` and `docs/gameplay.md` for the whole of it. In short:

- **The world:** 20 km of coast (Tal-y-bont to Tremadog) from 1 m LiDAR and OpenStreetMap, streamed as you travel: terrain
  coloured by land cover, roads, buildings with windows, doors and rooms, walls and fences, the
  castle, water, woods, the Cambrian line and Llanbedr airfield; OS Terrain 50 out to the horizon. Far
  off, every tile's ground is drawn from `coarse.bin` (4 m) coloured from `coarse_cover.bin` (8 m land
  cover), till its detailed tile loads.
- **The sky:** a day and night, weather, the moon's real phase, and haze and fog as the air makes
  them (`src/world/fog.ts`).
- **Getting about:** walking, cars (yours, or taken from the traffic), bicycles, trains to a
  timetable with replacement coaches, light aircraft and airliners, the free camera.
- **The town:** people walking the streets, traffic, pubs with regulars, people indoors to talk to,
  dealers.
- **Trouble:** fighting, weapons, a wanted level and the police, substances and their effects,
  explosions, natural disasters.
- **The rest:** a pause menu (Options, Video Settings, God Mode, Controls, About), a command
  console, saving, English and Welsh.
- **The Switch port** (`ports/`): all of the above, from the same TypeScript run in QuickJS, drawn
  by a small C++ core; the world baked from the web loader. See `ports/README.md`.

## How it is put together

```
world.toml                 origin (E 258100, N 331250), bounds, tile size, backdrop size, the detailed areas
regions/gogledd-cymru/sources.toml      every dataset: url, sha256, licence, attribution
regions/gogledd-cymru/osm/             the OpenStreetMap snapshot (committed, ODbL)
pipeline/ardudwy_pipeline/ Python + GDAL, run only inside Docker
  fetch.py   osm.py        verified downloads; snapshot refresh (OSTN15 grid)
  terrain.py backdrop.py   tiles (with water carving) and the backdrop
  roads.py   buildings.py  roofs.py   water.py   vegetation.py   structures.py
  landcover.py barriers.py places.py railway.py airfield.py tilecache.py
  build.py   __main__.py   writes public/regions/gogledd-cymru/; commands fetch, build, places, railway, airfield,
                           coverage, refresh-osm, refresh-places, refresh-railway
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
- **Generated output (`public/regions/gogledd-cymru/`) and downloads (`data/`) are
  git-ignored.** The `.gitignore` patterns are anchored (`/data/`); an
  unanchored `data/` once hid `regions/gogledd-cymru/osm/` and kept the snapshot out of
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

**Now (2026-12-14)**
- **The Switch's frame rate on the console itself** hasn't been measured since the performance pass
  (the stats box and the log now give it); the town's scripts in QuickJS are the likely next cost.
- **Untried on the console:** the Switch keyboard for the command console, and audio output.
- On the Switch the platform boards draw over buildings in front of them, and the timetable's
  columns don't line up (its font isn't fixed-width).

**From 2026-12-12, not all re-checked since** (several are fixed: buildings have windows, doors and
slate roofs, walls and fences are drawn, the ground is coloured by land cover)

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
- Streams and drains are not drawn. A building mapped as a multipolygon with a courtyard (an inner
  ring) is left out; those without are kept.

## What to do next

1. **Measure the Switch on the console** (the stats box, `ardudwy.log`, `ports/switch/sample.sh`) and
   take the next performance step from what it shows.
2. **The rough edges above.**
3. **The Xbox:** a UWP build in Developer Mode (`ports/xbox/README.md`).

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
- **Overpass is flaky.** `refresh-osm` often needs several tries. `OVERPASS_URL` points the
  refreshes at a mirror.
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
- **Rebuilding the world** takes a few minutes from nothing; tiles whose inputs haven't changed are
  copied from `data/cache/tiles/`. It swaps `public/regions/gogledd-cymru/` in only when complete, and remakes the
  place names, railway and airfield.

## Place names (districts)

`docker compose run --rm -e PROJ_NETWORK=ON pipeline python -m ardudwy_pipeline refresh-places`
refreshes `regions/gogledd-cymru/osm/osm-places.json` (OSM place nodes within 3 km of the
detailed tiles); `docker compose run --rm pipeline python -m ardudwy_pipeline places`
writes `public/regions/gogledd-cymru/places.json` from it and the named areas in the main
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
