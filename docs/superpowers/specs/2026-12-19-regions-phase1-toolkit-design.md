# Phase 1: the region toolkit

> **Status, 2026-12-25:** Built (#37).

Phase 1 of `2026-12-15-regions-toolkit-roadmap.md`. The engine names no place; Ardudwy's content moves into a
region pack, and a new region can be started from national data alone.

## Owner decisions (2026-12-19)

- The whole roadmap, at full speed. A stabilisation review with in-game captures comes after the last phase.
- **All of Gogledd Cymru comes before Leicestershire.** That means the six counties: Ynys Môn, Gwynedd, Conwy,
  Sir Ddinbych, Sir y Fflint and Wrecsam.

## Calls made for the owner (to be corrected if wrong)

- **One pack for North Wales.** The pack is `regions/gogledd-cymru/`, and today's Ardudwy map is its first
  built area. The map grows outward from here, so there is no pack to rename later. Leicestershire will be its
  own pack.
- **The rest of the roadmap's decisions:**
  - Switch: 1 m terrain in the towns and 2 m beyond them.
  - Web: one site, with each region under its own path.
  - Leicestershire: arrival at East Midlands Airport, by flight only.

## The pack

```
regions/<id>/
  region.toml      id, names, languages, origin, bounds, tile size, detail areas, sea level, neighbours
  sources.toml     its datasets (moved from pipeline/sources.toml)
  osm/             its OpenStreetMap snapshots (moved from pipeline/data/)
  index.ts         the region's content and behaviour, as a `Region` (src/region/api.ts)
  content/*.ts     authored data that index.ts gathers: castle plans, dialogue, pubs, timetables, look, …
```

- **World output.** A region's world goes to `public/regions/<id>/`, and the web game loads it from there.
  - Today's single region moves from `public/world/` to `public/regions/gogledd-cymru/`.
  - The bake, the tests that read the world, and the native packaging take their path from the active region.
  - The native app keeps its own `Resources/world/` folder.
- **Pipeline.** Every command takes `--region <id>`, defaulting to `gogledd-cymru`. It reads
  `regions/<id>/region.toml` and `regions/<id>/sources.toml`. The tile cache stays shared, because its keys
  already hash the inputs.

## The script API (`src/region/api.ts`, `REGION_API = 1`)

A region is one object of type `Region`. The web game and `port.ts` (QuickJS) both bundle it.

| Part | Holds | Replaces |
|---|---|---|
| `id`, `names`, `languages`, `worldPath` | identity, and where its world is served from | `WORLD_URL`, `dataPath("world/")` |
| `seaLevel`, `bridgeDatum` | the water's level | `look.SEA_LEVEL`, `SEA_LEVEL_FOR_BRIDGES` |
| `start`, `spots`, `beachCarPark` | default view, teleport targets, where a lost car is brought | `DEFAULT_START`, "Castell Harlech" (0, 30), `BEACH_CAR_PARK`, app.h start |
| `look` | paints, door colours, step colour, terrace house size, backdrop bands, material photos, how towns split by height (`districts`) | module constants |
| `text` | loading lines, about text, the second-language table, dialogue sets | lang.ts and loading.ts tables, dialogue.ts |
| `pubs`, `drinks`, `fares`, `buses` | services and prices | pubs.ts, fares.ts, busService.ts |
| `structures` | plan and drawn towers per structure name from the manifest | the `"Castell Harlech"` test in world.ts |
| `characters` | named characters: look, haunts, how they talk and act (hooks) | Dewi in main.ts, port.ts, talk.ts, human.ts |
| `privateZones` | a water body and the gate into it, the key, the warnings (hooks) | the reservoir in main.ts, port.ts, publicLand.ts, reservoir.ts |
| `airfield` | its name and circuit | `AIRFIELD`, the circuit in planes.ts, the map label |

- **Hooks.** Hooks are plain functions with engine state passed in. Each place where `main.ts` and `port.ts`
  each carry a copy of Dewi or the reservoir becomes one shared engine module that calls the hook.
- **Engine-side lookup.** `src/region/active.ts` provides `region()`, decided once as that module loads, from
  `?region=<id>` on the web or the default `gogledd-cymru` (amended 2026-12-19, after review).
  - One region per run: going to another region is a new page or native session (Phase 4's flight between maps
    loads the other region that way).
  - Engine modules read the region as they load, so there's no `setRegion`.
  - A pack may take values only from engine modules that don't read the region as they load. A test holds
    this; anything else would be read before it was made.

## The starter kit

- **Pipeline command.** `pipeline new-region <id> --bounds e0 n0 e1 n1 [--origin e n]` writes a pack:
  - a `region.toml` with the whole box as one detailed area;
  - a `sources.toml` with Welsh Government LiDAR windows in Wales, or Environment Agency LiDAR in England,
    plus Terrain 50;
  - an `index.ts` with empty content and the start view at the box's middle.
- **Fetching OSM.** `refresh-osm --region <id>` fetches that pack's snapshots.

## Done when (the roadmap's)

- **Ardudwy unchanged.** It builds as `regions/gogledd-cymru` with nothing visibly different: the regression
  shots, web and native, match `main` (and the current branch for features not on main).
- **A throwaway test region plays.** A small region elsewhere (`regions/test-dolgellau`) builds and plays from
  the starter kit alone, with `?region=test-dolgellau` on the web.
