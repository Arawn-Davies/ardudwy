# Ardudwy (working title): open-world Harlech in the browser

Date: 2026-12-12
Status: built, and long outgrown (three counties' maps, native ports, trains, aircraft). Kept as the first intent; for
the game as it is, see `docs/gameplay.md` and `docs/handoff.md`.

## Intent

An open-world sandbox game set in Harlech, Gwynedd, playable in a desktop
browser. It is a personal project by someone who knows the town well: the
measure of success is that someone who knows Harlech recognises it
immediately — the lie of the land, the streets, the castle on its rock, the
view across Morfa Harlech and Bae Tremadog to Eryri and Llŷn.

The genre is the third-person open-world driving/crime sandbox. This is an
original game in that genre.

## Goals (first release: "the slice")

1. A roughly 2 × 2 km slice of Harlech built from real geodata: upper town,
   castle, Stryd Fawr, Ffordd Pen Llech, lower town, the station and
   Cambrian line, the A496, the golf links, dunes and beach.
2. Walk anywhere on foot in third person; get in and out of a car; drive on
   and off road.
3. Looks as real as open data and procedural generation allow: true terrain
   shape, true road layout, true building footprints and heights, local
   materials (grey stone, slate, render), plausible vegetation, sea, sky,
   weather, time of day.
4. Distant scenery is real too: the skyline of Eryri and Llŷn is visible
   from the castle and beach.
5. Built so the map grows outward tile by tile with no re-architecture.
6. Place names and signage in Welsh first, as on the ground.

## Non-goals (for this release)

- Police, wanted levels, weapons, combat. Police is the planned next
  feature; nothing in the slice should block it, but nothing is built for
  it now.
- Pedestrians, traffic, any NPCs.
- Missions, story, economy, saving progress.
- Building interiors.
- Multiplayer.
- Mobile and touch controls.
- Moving trains.
- Photogrammetry or photo-textured buildings.

## Anti-goals

- A generic town with a Welsh name on it. If the terrain, streets or
  skyline are wrong, the release has failed even if everything works.
- Anything taken from an existing game: names, characters, logos, fonts,
  HUD layout, music, map, missions. No title patterned on "Theft Auto".
- Real vehicle makes, badges, or real business names and shop branding.
  Generic shopfronts only.
- Real people. No private individuals, no named residents.
- Tooling installed on the host machine beyond what is already there
  (Docker, Node, npm, git). The geodata tooling runs in Docker.

## Constraints

- Desktop browsers, WebGL 2. Keyboard and mouse, plus gamepad.
- Target: 60 fps in Chrome on the author's machine (MacBook Pro, M1 Pro,
  32 GB) with a 1920 × 1080 render resolution, upscaled to the window. A
  resolution-scale setting exists from the start; the Retina panel is never
  rendered at native resolution.
- First load under about 50 MB; further tiles stream on demand.
- Static hosting only: no game server.
- Open data only, with attribution shown in an in-game credits screen:
  - Welsh Government 1 m LiDAR, published on DataMapWales (Open Government
    Licence v3)
  - OpenStreetMap (ODbL, "© OpenStreetMap contributors")
  - Ordnance Survey OpenData (OGL v3, Crown copyright)
- Any third-party model, texture or sound must be CC0 or CC-BY, recorded in
  a licence manifest in the repo.
- Reference material: anything may be looked at to get the look right
  (photos, street-level imagery, Cadw plans), but only as a reference for
  the eye. Nothing is traced, copied or used as a texture unless it meets
  the licence rule above or is the author's own photograph.
- Hosting: public eventually (see Public release). Built tiles are
  git-ignored and rebuilt from the pipeline, not committed.

## Review

The author is the judge of "recognisable". Each build step ends with the
author playing it and visiting the fixed list of spots; a step is not done
until they say it looks right or name what is wrong.

## Approaches

**A. Deep slice first (chosen).** About 2 × 2 km of Harlech at 1 m terrain
resolution, with walking and driving, on a tile-streaming layout from the
start. Proves the realism pipeline on the place that matters most; growing
the map is then more data through the same pipeline.

**B. Wide and shallow first.** All of Ardudwy from 50 m terrain, driving
only. Gives the long coast drive early but leaves the town as boxes for a
long time, which works against the point of the project.

**C. Hand-built approximation.** Model the town by eye. Dropped: it cannot
reach the accuracy wanted and does not scale past the town.

The author picked A, as a pure sandbox, with police to follow later.

## Decided by the author

- Setting: Harlech / Gwynedd, as realistic as practical; exact photographic
  accuracy is not required.
- Open world, pure sandbox for now.
- Browser / WebGL for now.
- Not named after, or styled on, the game that inspired it.

## Design (Claude's calls unless marked otherwise)

### Stack

- TypeScript, Vite, Three.js (WebGL 2 renderer), Rapier (WASM) for physics.
- Vitest for unit tests.
- Geodata pipeline: Python with GDAL, run in a Docker image defined in the
  repo. Invoked through Docker Compose.
- New git repository at `~/src/personal/ardudwy`. Nothing is pushed
  anywhere without the author's say-so.

### World coordinates

- British National Grid metres, shifted to a local origin near the castle
  (about E 258100, N 331250 — to be confirmed against the data). One unit is
  one metre. Y up; X east; Z south.
- Slice bounds are a pipeline config value, aligned to the tile grid. The
  starting box is roughly E 256800–259200, N 330200–332400 and is adjusted
  once the data is on screen so the beach, castle and upper town all fit.

### Tiles

- The world is a grid of 256 m square tiles. Each tile is a directory of
  built artefacts: heightmap, splat/land-cover map, road meshes, building
  meshes, vegetation instance lists, collision data.
- The runtime loads tiles around the player and unloads distant ones, with
  lower-detail terrain further out.
- Beyond the detailed slice, a single low-resolution backdrop mesh built
  from OS Terrain 50 covers roughly 40 km around, so mountains and the Llŷn
  coast sit correctly on the horizon. It is not walkable.

### Pipeline (offline, deterministic)

Inputs are downloaded once into a git-ignored cache; outputs are tile
artefacts the game loads. Same inputs give byte-identical outputs.

1. Terrain: NRW 1 m LiDAR DTM → per-tile 16-bit heightmaps. Gaps (sea,
   voids) filled from OS Terrain 50 and a flat sea level.
2. Building heights: LiDAR DSM minus DTM, sampled inside OSM building
   footprints. Fallback to a default by building type where LiDAR is
   missing.
3. Roads and paths: OSM ways → ribbon meshes draped on the terrain, width
   and surface by road class. Terrain is flattened across the carriageway
   so roads are driveable. Kerbs and pavements where OSM says so.
4. Buildings: footprints extruded to measured height, with generated
   pitched slate roofs, chimneys, windows and doors, and wall material
   picked from a small local palette. Seeded by OSM id so every build gives
   the same town.
5. Land cover: OSM land use plus slope and height → splat map (grass,
   bracken, rock, sand, dune grass, tarmac) and instance lists for trees,
   gorse, drystone walls, fences.
6. Railway: Cambrian line track and Harlech station as static meshes.
7. Collision: terrain heightfields, building boxes/hulls, wall segments.

### Landmarks

Three places get hand attention because generated boxes will not do:

- **Castell Harlech** — the release's centrepiece. First pass built from
  its footprint and LiDAR surface model; then walls, towers and gatehouse
  written as parametric geometry in code (no modelling tool, nothing new
  installed). Walkable at ground level: the approach, the gatehouse passage
  and the inner ward, with accurate collision. Wall-walks, tower stairs and
  tower interiors are out of this release.
- **Ffordd Pen Llech** — the gradient must be right and must be felt in the
  car. Checked against the LiDAR profile.
- **The beach and dunes** — sand, marram grass, the long view north.

This list is the author's to change; it is the place where local knowledge
matters most.

### Welsh names and signs

- HUD place names, plus a small set of in-world signs: street nameplates,
  the station sign and the town entry signs. No shopfront lettering.
- Text comes from OSM `name:cy`, falling back to `name`. Every string the
  game shows is collected in one file for the author to check; nothing is
  machine-translated into Welsh.

### Field boundaries

Walls, fences and hedges are placed only where data shows them: OSM
barrier ways, plus linear features clearly visible in the LiDAR surface
model. None are invented. A bare stretch of hillside is preferred to a
wrong wall.

### Player and vehicle

- Third-person character: walk, run, jump, simple capsule collision,
  follow camera.
- One car: Rapier raycast-vehicle controller, tuned for a small hatchback.
  Enter and exit with a key. Handbrake, reverse, simple engine and tyre
  sound. Generic unbranded model.
- Controls: WASD and mouse; gamepad with the usual driving layout.
- No damage model, no fuel, no death. Falling in the sea or off the map
  puts the player back at the last safe spot.

### Atmosphere

- Time-of-day cycle with physically based sky and sun, shadow cascades.
- Weather states: clear, overcast, rain, sea mist. It rains often.
- Sea: animated water in Bae Tremadog at a fixed tide level.
- Ambient sound: wind, sea, gulls, rain.

### HUD and screens

Minimal: a small north-up minimap drawn from the road data, speed when
driving, current place name in Welsh. A pause screen with controls and the
credits/attribution. Own visual design throughout.

### Build order

1. Repo, Docker pipeline, terrain tiles; fly a camera over real Harlech
   terrain with the mountain backdrop.
2. Walk on it: character, collision, tile streaming.
3. Roads and generated buildings.
4. The car.
5. Land cover, vegetation, sea, sky, weather, sound.
6. Landmarks: castle, Pen Llech, beach.
7. HUD, credits, performance pass.

Each step ends with something playable in the browser.

### Testing

- Pipeline: unit tests for each stage on small fixture data; a determinism
  test (two runs, identical output hashes); tile-edge tests (neighbouring
  heightmaps agree along shared edges).
- Runtime: unit tests for tile streaming, coordinate conversion and input
  mapping. Physics and visuals are checked by playing, with a fixed list of
  spots to visit (castle gate, top and bottom of Pen Llech, station, beach).
- A frame-time readout in a debug overlay; the performance target is
  checked at those same spots.

## Left to the builder

- Exact tile LOD scheme, mesh formats (glTF/Draco or custom binary) and
  texture compression.
- How LiDAR and OSM are fetched (which download endpoints, which extract),
  provided the licences above hold and the cache is reproducible.
- Building generator details and the material palette, within "looks like
  Harlech".
- Source of the car model, textures and sounds, within the licence rule.
- Shadow, water and sky techniques, within the performance target.

## Public release (author's decision: yes, public)

- The game is meant to be played by others. Where it is hosted is decided
  when there is something worth showing; until then it runs locally.
  Publishing and pushing remain the author's actions.
- Map tiles derived from OpenStreetMap are published under ODbL with
  attribution; NRW and OS attribution as listed under Constraints.
- Code licence: MIT (Claude's call; the author can change it before the
  repo goes public).
- Built tiles stay out of git. For a public build they are produced by the
  pipeline and uploaded with the site, not committed.
- The repo is treated as public from the first commit: no secrets, no
  personal details, no private paths.

## The author's photographs (author's decision: will provide)

- The author will supply their own photos of Harlech once downloaded.
  Until then, work proceeds by eye from reference.
- Originals live in a git-ignored folder and are never committed.
- Photos are used as reference for shapes, colours and materials, and as
  source for surface textures (stone, slate, render, sand).
- Anything derived from a photo that goes into the public game has its
  metadata (location, device, date) stripped and contains no people, faces,
  number plates or house interiors.

## Known risks

- LiDAR coverage or resolution over the slice may be patchier than
  expected; step 1 finds out before anything depends on it.
- OSM building coverage in Harlech may be incomplete; missing footprints
  could be traced from LiDAR, which would add work to step 3.
- Generated buildings will look plausible, not exact. Individual houses
  will not match their real appearance.
