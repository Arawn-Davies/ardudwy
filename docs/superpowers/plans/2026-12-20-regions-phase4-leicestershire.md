# Phase 4: Leicester and Leicestershire, reached by air — Implementation Plan

> **Status, 2026-12-25:** The land and the flight are done (#39, #40). On the desktop the flight has been replaced by one joined map (`specs/2026-12-24-one-map-design.md`).

> For agentic workers: executed inline (superpowers:executing-plans); the owner chose full speed, no check-ins.

**Goal:** A second region, `regions/leicestershire`, with no land joining it to Wales, reached by flying east from
Gwynedd and left by flying west.

**Spec:** `docs/superpowers/specs/2026-12-15-regions-toolkit-roadmap.md`, Phase 4.

## Global constraints

- The toolkit's general mechanisms only (region.toml, the region's `index.ts`, the pipeline's commands): nothing
  special-cased for Leicestershire in the engine.
- Commit locally only; test-first; every change checked on web and native.

## Already done (Phase 3 work that served this)

- Region pack: `new-region leicestershire` (bounds E 430000–490000, N 282000–338000; origin E 460000 N 310000).
- Travel between regions, web and native (`src/region/travel.ts`): leaving past an edge, arriving on approach to
  the longest runway; money, wanted level, time and weather carried; the native fade.
- Data downloads: EA 1 m DTM/DSM (WCS, resumable), Terrain 50, OSM in 8 km pieces, places.
- County-scale build: roofs recovered from the LiDAR a piece at a time (the one-window search ran out of memory).

## Tasks

### Task 1: The build, the bake, flying there and back

- `build` (in progress), then `ports/bake.sh --region leicestershire` (queued after the builds).
- Check the airfield data: East Midlands (09/27) and Leicester Airport (10/28) in `airfield.json`; the arrival uses
  the longest runway (East Midlands).
- Fly Gwynedd → Leicestershire → Gwynedd on web and native; shots on approach at both ends.
- Commit `regions/leicestershire`.

### Task 2: The "flying east" scene

- During the fade (web and native), a short scene: your aircraft over cloud, heading east (west on the way back),
  the destination named. Pure timing in `travel.ts` (how long, what's said); drawn by each host.

### Task 3: The city and county

- Leicester's landmarks as named places on the map and the HUD: the Clock Tower, the cathedral, the market, the
  stadiums, the National Space Centre, the universities, the Golden Mile (OSM names; a `region.toml` list of the
  ones OSM doesn't tag as places).
- The towns: Loughborough, Hinckley, Market Harborough, Melton Mowbray, Coalville — places and their life (shops,
  pubs, people from the map, as Harlech's).
- Bradgate Park, Charnwood Forest; Rutland Water on the edge (bounds east to E 495000).

### Task 4: Networks

- The Midland Main Line: four tracks through Leicester. The railway builder chains one line with loops; it is
  generalised to parallel tracks (signalling already handles any number of loops).
- The Great Central heritage line.
- The M1 and M69 as roads (from OSM, motorway kind: drawn, driven, no pedestrians).

### Task 5: Checks

- The full regression run (suite, contact and door sheets, bridge drive, the shot list) for both regions.
- Budgets: the sectors within size; native peak memory with Leicestershire loaded.
