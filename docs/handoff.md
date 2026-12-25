# Annwn: handoff

Brought up to date 2026-12-25. State of the project for whoever picks it up next, human or agent. `README.md` and the
rest of `docs/` cover how to build and play; this covers where things stand, what was decided and why, and what to do
next.

## What this is

An open-world sandbox game set in real places, built from open geodata. It began as Harlech and the Ardudwy coast, in
the browser. It's now all of North Wales, the Marches and Leicestershire, in the browser, as a native macOS app, and as
a homebrew port for the Switch. It is an original game in the third-person driving-sandbox genre: nothing is taken from
any existing game, and the title must not be patterned on one.

The measure of success is that someone who knows Harlech recognises it.

## Where things stand

| | State |
|---|---|
| **Gogledd Cymru** | All six counties built: 139,025 tiles of 256 m, 615,000 buildings. Ardudwy has hand-made content; elsewhere it's the land, streets, buildings, traffic and people the data gives |
| **Y Gororau** | Built: 63,844 tiles, from Newtown and Welshpool to Shrewsbury, Chester and the Wirral. No content of its own yet |
| **Leicestershire** | Built: 51,920 tiles, 658,000 buildings. The Clock Tower and the city's own mix of house styles; no other content yet |
| **One map** | In the browser and the native game: Leicestershire joined on east of Shrewsbury by the A5. The Switch still has separate maps with a flight between them. Trains run on the Cambrian line alone |
| **Buildings and streets** | Scanned brick, stone, render and roofs by place; set-in windows with rooms; kerbs, pavements and markings; interiors by what a building is |
| **The player** | One continuous MakeHuman body, five builds, both sexes, all clothes cut from it. The crowd still has the older figure |
| **macOS app** | The best version: the joined map, about 60 fps at 1280 × 720 in Harlech and Welshpool on an M1 Pro |
| **Switch** | Builds in CI. Not tried on a console since the counties, the new buildings and the new body went in |
| **Windows, Linux** | Linux builds in Docker (`ports/desktop/build.sh`). Windows has the build script but isn't in CI or checked. Nothing packaged |
| **Xbox** | The browser version runs in Edge; a native build is only a plan (`ports/xbox/README.md`) |

`main` is protected by a ruleset: changes go through pull requests, and CI runs on each (the web game's types, tests
and build; the pipeline's tests; the Switch `.nro`; the macOS app). Changes to docs alone don't run it. There are about
1,560 web tests and 360 pipeline and bake tests.

## How it is put together

```
regions/<id>/               a place: region.toml (origin, bounds, detailed areas, joins), sources.toml (its data),
                            osm/ (snapshots, ODbL), index.ts and content/ (the game's side of it)
  gogledd-cymru/  y-gororau/  leicestershire/     the maps      test-dolgellau/   a 5 km² one, for trying things
pipeline/ardudwy_pipeline/  Python and GDAL, run only inside Docker: data in, public/regions/<id>/ out
src/                        the game. src/main.ts is the browser's; src/shared/port.ts the native ports' way in
  region/                   what a region is (api.ts), which one is played, travel and joins
  world/                    loading, terrain, buildings, skins, streets, interiors, water, trains, sky
  npc/                      the player's body and clothes, people, traffic
  player/ air/ boats/       walking, falling, cars; aircraft; boats
  camera/ input/ ui/ game/  the camera; keys and pads; menus and maps; God Mode, the console, saved games
scripts/                    body/ (makes the player's body), headless/ (checks in a real browser), region helpers
ports/                      the bake, the C++ core, and a folder per platform (ports/README.md)
```

**The engine names no place.** Nothing in `src/` may mention a town: that belongs in `regions/<id>/`, and a test
enforces it (`src/region/noPlaceInEngine.test.ts`).

Conventions worth knowing before touching anything:

- **Coordinates:** British National Grid metres minus the region's origin. X east, Y up, **Z south**. Heading 0 faces
  north (−Z); positive turns left. On the joined map Leicestershire is moved by x +131072, z +8192, whole sectors, so
  its files don't change.
- **Heights on disk:** little-endian uint16, `metres = v * 0.02 − 100`. Tiles are 257 × 257 with shared edges.
- **Sectors:** 4096 m squares (16 × 16 tiles). Everything near you is loaded and dropped by sector.
- **`groundHeight` follows the triangles actually drawn** at stride 2, not a smooth blend. Things are draped on that
  surface.
- **Builds are deterministic.** Same inputs, byte-identical outputs; there are tests for it.
- **Generated output (`public/regions/<id>/`, `ports/build/`) and downloads (`data/`) are git-ignored.**
- **The figure:** its front is −Z and its joints turn in the order YXZ. `src/npc/body.ts` is the body and the cutting of
  cloth, `clothes.ts` every garment, `skirt.ts` skirts and dresses, `avatar.ts` puts them on. The web skins it on the
  GPU; the native ports bend it on the CPU (`ports/core/src/body.cpp`).
- **QuickJS has no JIT.** What's quick in a browser can be a visible stop natively. A new outfit costs a quarter to
  three quarters of a second there; keep per-frame work out of closures that refer to themselves
  (`docs/desktop-bench.md`).

## Decisions that differ from the first design, and why

- **LiDAR publisher is Welsh Government, not NRW**, with the Environment Agency's in England.
- **OpenStreetMap rather than the OS APIs** for roads and buildings. OS open data has no house-level footprints or
  paths outside its simplified buildings, and OS premium data isn't open-licensed.
- **The OpenStreetMap snapshots are committed**, so builds don't depend on the live map. They stay under ODbL, not the
  repo's MIT licence.
- **The car is a simple kinematic model, not a physics engine.** One module (`src/player/car.ts`).
- **Buildings missing from the map are recovered from LiDAR.** The rule was measured against Harlech's mapped houses:
  it keeps 23 of 27 unmapped houses checked by eye in lower Harlech.
- **Leicestershire is beside Shrewsbury, not at its true distance.** The owner's choice: no Telford or Birmingham, just
  the A5 across a short stretch of country (`docs/superpowers/specs/2026-12-24-one-map-design.md`).
- **Saves belong to the game, not the region.** Money, health and clothes follow you everywhere.
- **No imagery from Google or other map services.** Only CC0 scans, openly licensed data and public-domain plans.

## Places to check after any change

The browser game accepts `?e=&n=&h=&heading=&pitch=` to start the camera anywhere; the native one `--at X Z --yaw R`.

- **Lower Harlech estate:** `?e=258130&n=331760&h=70&heading=40&pitch=-22`. OpenStreetMap has no buildings mapped here;
  they come from LiDAR.
- **The reservoir** (OSM way 331141224): `?e=258400&n=330985&h=125&heading=50&pitch=-22`. It must be drawn, sit in its
  basin, and have no false buildings beside it.
- **The castle from the south-west:** the default start view.
- **The whole map.** After any region build or bake, look at the whole map zoomed out, not only a few towns: missing
  blocks and missing sea have got through town screenshots before.
- **Fences and walls** never cross a road, and every enclosure has a way out.

The owner will judge these first. Do not record why in this repo: it is public, and the design forbids personal details
and named residents.

## Known problems

**The map**
- Only the A5 is laid across the join. The other roads there (about 18 on Leicestershire's side, 49 on Y Gororau's)
  stop at it, because the places they'd lead to aren't next to each other.
- North and south of the join, where one map reaches further than the other, only the backdrop is drawn.
- The engine still takes its rules (pubs, looks, language) from one region at a time, not from where you are on the
  joined map.
- Shrewsbury's railway has one line where several meet.
- Region packs' attribution text for buildings' heights names Welsh Government LiDAR even in Leicestershire.

**Buildings and streets**
- Some hedges look like plastic, some shops have no shopfront, pebbledash can come out too dark, and lintels and feet on
  pavements aren't always right.
- The browser's Classic renderer and night haven't been checked with the new surfaces as closely as the native game.

**People**
- The crowd has the old jointed figure, not the new body.
- The hairline is jagged close up, and long hair can show through a top.
- The new body hasn't been checked in the game in every pose: driving, cycling, swimming, parachuting, the jetpack,
  and holding each weapon.
- Bailing out of boats, trains and buses hasn't been tried.

**The Switch**
- Nothing since the counties went in has been measured on a console: memory, frame rate, and the cost of bending the new
  body on its CPU.

**Older, small**
- The car collides as one 1.2 m circle; its nose and tail can sink into walls.
- In the native game a car's rear light clusters are bright pale stripes after dark, not red.
- Streams and drains aren't drawn, and buildings with courtyards are left out.
- The OS Terrain 50 link serves the latest release, so `fetch` fails its checksum after each OS update until the
  checksum is recorded again.
- The castle disappears silently if its outline is remapped as a relation.

## What to do next

1. **The new body in the streets:** proper men and women, with something to keep the crowd cheap.
2. **Rebuild time:** a Gogledd Cymru build with nothing changed takes an hour, 39 minutes of it levelling every tile
   across its roads again (`ports/INCREMENTAL.md`).
3. **Bake Gogledd Cymru again** with today's code (Leicestershire was rebuilt and baked on 2026-12-25).
4. **The joined map on the Switch,** and rules by place.
5. **More sound** (`docs/superpowers/specs/2026-12-24-audio-design.md`): the effects are in, all made in code. Still to
   come: recordings where those sound like toys, music, the car radio and voices.
6. **Volumetric clouds** (the one-map design's last section).
7. **The Switch on a console:** measure, then fix what that shows.

The regions still to come are in the [roadmap](superpowers/specs/2026-12-15-regions-toolkit-roadmap.md).

## Working rules the owner has set

- **Never push without an explicit go-ahead in the same message.** Commit locally as you go.
- **Never merge a pull request, and don't suggest merging.** One branch and one pull request at a time, free of
  conflicts with `main`.
- **No AI attribution** in commits, PR bodies or anywhere else. Commits use the existing global git identity.
- **Nothing installed on the host.** Docker for the pipeline; `npm ci` inside the project only.
- **No secrets, personal details, addresses of machines or paths on them in the repo.**
- **County-sized builds, bakes and deploys only when asked.**
- **Scope:** build what was asked. Report neighbouring problems; do not fix them unasked.
- **Test first.** Every behaviour change has a failing test before the code. Follow the existing test files for style.
- **Don't run Prettier** over the code; keep the style that's there.
- **The Switch port stays offline.**

## Practical notes

- **Pushing:** plain `git push` can fail on the macOS keychain in a non-interactive shell. Use the GitHub CLI's
  credentials for the one command:
  `git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push ...`
- **Overpass is flaky and slow for a county.** Read a Geofabrik extract instead (`ARDUDWY_OSM_EXTRACT`), or point
  `OVERPASS_URL` at a mirror. `scripts/until-done.sh` runs a command till it succeeds.
- **Coordinate conversion needs the OSTN15 grid** (`PROJ_NETWORK=ON`). The refreshes check a control point and refuse to
  run without it.
- **Don't edit `pipeline/` while a build runs,** nor the bake's inputs while a bake does: both read the code as they go.
- **Checking in a browser:** `scripts/headless/README.md`. In development builds `window.ardudwyDebug` exposes the
  pedestrians, their mesh and the camera.
- **Checking the native game:** `--shot FILE.ppm --frames N --at X Z --yaw R --time HH:MM` renders a frame and exits;
  `--press` works the buttons, and `--save DIR/` plays on a copy of a save. `kill -USR1` on a running game writes
  `frame.ppm` to its save folder.
- **Do not run `vitest --root /`.** It scans the whole disk.

### Servers: playing and developing apart

- **5173 (http) and 5443 (https, for controllers on other devices)** serve the built `dist/` with `scripts/serve.mjs`
  (`docs/building.md`). They never reload a player's tab: a running game checks `dist/version.json` every minute and
  shows a quiet note when there's a newer build.
- **5174, for development and headless tests:** `npx vite --port 5174`, with hot reloading. Point test scripts here,
  never at 5173.
