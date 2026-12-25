# Regions Phase 1: the toolkit — Implementation Plan

> **Status, 2026-12-25:** Done (#37), 2026-12-21. Its boxes were never ticked as the work went in.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The engine names no place. Ardudwy's content and behaviour live in `regions/gogledd-cymru/`, and a new
region can be built and played from national data alone.

**Architecture:**
- A `Region` object (`src/region/api.ts`) holds a pack's data, look and hooks. `src/region/active.ts` hands it
  to the engine. The web bundle and the QuickJS bundle (`port.ts`) both import it.
- The pipeline takes `--region <id>` and writes to `public/regions/<id>/`.

**Tech Stack:** TypeScript, Three.js, Vitest; the Python pipeline in Docker (pytest); the C++/SDL native port.

**Spec:** `docs/superpowers/specs/2026-12-19-regions-phase1-toolkit-design.md` (the roadmap is
`docs/superpowers/specs/2026-12-15-regions-toolkit-roadmap.md`)

## Global Constraints

- **Nothing changes in the game for this region.** The baked world from `ports/bake.sh` must be byte-identical
  to the Task 0 baseline. The fixed shot list, web and native, must look the same.
- **Every behaviour change is test-first.**
  - Pipeline: `docker compose run --rm pipeline python3 -m pytest -q pipeline/tests`.
  - Game: `npx vitest run` and `npx tsc --noEmit -p .`.
- **Commits:** local commits only; no push. No AI attribution. Never run prettier.
- **Host and repo hygiene:** no host installs. No IPs, hosts or personal details in the repo.
- **Region ids:** `gogledd-cymru` is the default region; ids are lower-case `[a-z0-9-]+`.

## Review Focus

1. **A region with no castle, airfield, characters or private zones.** The game starts and plays. Task 7's test
   region pins this.
2. **Saved games and saved start views from before the move.** They still load where they were. Task 2 pins
   this with a test on `parseStartView` and saves.
3. **The native app still finds its world in `Resources/world/`.** The Task 8 native shots cover this.
4. **Both copies of the Dewi and reservoir behaviour** (`main.ts` and `port.ts`) go through the one shared
   module, so they can't drift. Task 6 has a test on each side.
5. **An unknown `?region=` value on the web.** It falls back to the default region with a console warning,
   never a blank page. Task 7 pins this.

---

### Task 0: Baseline

- [ ] **Step 1:** Run `ports/capture.sh && ports/bake.sh --force`, then copy `ports/build/world/` to
  `.superpowers/sdd/2026-12-19-regions/baseline-bake/`.
  - Write `find . -type f -exec shasum {} +` of it to `baseline-bake.sha`.
- [ ] **Step 2:** Take the native shots for the fixed list (Harlech station at (10, −205) both ways, the line
  at (63, −299), Penyrhwylfa, the reservoir, the castle, a street at night, plus Maentwrog (8376, −9285)).
  - Put them in `baseline-shots/`.
- [ ] **Step 3:** Ledger line `Task 0: complete (baseline <sha of the sha file>)`.

### Task 1: The Region API and the pack skeleton

**Files:**
- Create: `src/region/api.ts`, `src/region/active.ts`, `regions/gogledd-cymru/index.ts`
- Modify: `tsconfig.json` (include `regions`), `src/shared/look.ts` (`SEA_LEVEL`)
- Test: `src/region/active.test.ts`

**Interfaces:**
- Produces:
  - `type Region = { api: 1; id: string; names: { en: string; cy?: string }; languages: string[]; worldPath: string; seaLevel: number; bridgeDatum: number; start: { x: number; z: number; y: number; yaw: number } }`.
    Later tasks extend it; every field added later is optional, and the engine works when it's absent.
  - `region(): Region` and `setRegion(r: Region): void`, both in `src/region/active.ts`.
  - `REGION_API = 1`.

- [ ] **Step 1:** Write the test `the default region is Gogledd Cymru, served from its own path`:
  - `region().id === "gogledd-cymru"`
  - `region().worldPath === "regions/gogledd-cymru/"`
  - `region().seaLevel === 0.4`
  - `region().start` equals `{ x: -250, z: 250, y: 75, yaw: -Math.PI / 4 }`
- [ ] **Step 2:** Run it; it fails (module not found).
- [ ] **Step 3:** Implement. In `look.ts`, `SEA_LEVEL` becomes `region().seaLevel`, read at import (one region per
  run in Phase 1). In `main.ts`, `DEFAULT_START` comes from `region().start`.
- [ ] **Step 4:** Run the full vitest and tsc; all green.
- [ ] **Step 5:** Commit `Regions: the Region API, and Gogledd Cymru's pack holding the sea level and start`.

### Task 2: The world served from the region's path

**Files:**
- Modify:
  - `src/main.ts` (`WORLD_URL` becomes `region().worldPath`);
  - `pipeline/ardudwy_pipeline/__main__.py` (`OUT`);
  - `ports/bake.sh`, `ports/core/js/bake.ts` (input `public/` + `region().worldPath`);
  - the tests that read `public/world/` (`ports/core/js/castleTowers.test.ts` and any others `grep -rn "public/world"` finds);
  - `docs/building.md`.
- Move: `git`-ignored `public/world/` to `public/regions/gogledd-cymru/` (a plain `mv`).
- Test: `src/region/active.test.ts`, `pipeline/tests/test_regions.py`

- [ ] **Step 1:** Write the tests.
  - Pipeline: `test_a_regions_world_is_written_under_its_own_path`: `world_out("gogledd-cymru") == Path("public/regions/gogledd-cymru")`.
  - Game: `a start view saved before regions still loads where it was`: `parseStartView` on a saved
    `ports/views.json` entry gives the same position as before.
- [ ] **Step 2:** Run them; the first fails.
- [ ] **Step 3:** Implement `world_out(region_id: str) -> Path` in `__main__.py`. Every `OUT` use goes through it.
- [ ] **Step 4:** Make the bake and the tests find the world at the new path. Run `ports/bake.sh --force`; the
  sha list must equal the baseline's.
- [ ] **Step 5:** Full suites green. Commit `Regions: a region's world is served from regions/<id>/`.

### Task 3: The pipeline reads a region pack

**Files:**
- Move:
  - `world.toml` to `regions/gogledd-cymru/region.toml`, adding the `[region]` table: `id`, `name_en = "North Wales"`, `name_cy = "Gogledd Cymru"`, `languages = ["cy", "en"]`, `sea_level = 0.4`;
  - `pipeline/sources.toml` to `regions/gogledd-cymru/sources.toml`;
  - `pipeline/data/osm-*.json` to `regions/gogledd-cymru/osm/`.
- Modify: `pipeline/ardudwy_pipeline/__main__.py` (an `--region` argument on every command, default `gogledd-cymru`), `config.py`
- Test: `pipeline/tests/test_regions.py`

**Interfaces:**
- Produces: `load_region(region_id: str, root: Path = Path("regions")) -> tuple[WorldConfig, Path]`, returning
  the config and the pack directory.
- Consumes: Task 2's `world_out`.

- [ ] **Step 1:** Write the tests.
  - `test_the_default_region_is_todays_world`: `load_region("gogledd-cymru")[0]` has `origin_e == 258100`, `origin_n == 331250` and 34 areas.
  - `test_an_unknown_region_is_refused_by_name`: raises `ValueError` mentioning the id.
  - `test_the_region_argument_picks_the_pack`.
- [ ] **Step 2:** Run them; they fail.
- [ ] **Step 3:** Implement. Snapshot paths (`osm-harlech.json`, places, railway, additions) resolve under the
  pack's `osm/`.
- [ ] **Step 4:** Run the full pipeline suite. Run `build --region gogledd-cymru`: every tile must come from the
  cache, and the bake's sha list must equal the baseline's.
- [ ] **Step 5:** Commit `Regions: the pipeline builds a region pack (--region)`.

### Task 4: Ardudwy's data into the pack (class A)

**Files:**
- Create: `regions/gogledd-cymru/content/{pubs,dialogue,text,services,places,structures,zones}.ts`
- Modify:
  - `src/items/pubs.ts`, `src/npc/dialogue.ts`, `src/ui/loading.ts`, `src/ui/lang.ts`;
  - `src/world/fares.ts`, `src/world/busService.ts`, `src/game/recovery.ts`;
  - `src/world/barriers.ts`, `src/world/publicLand.ts`, `src/world/reservoir.ts`, `src/world/reservoirGate.ts`;
  - `src/world/castlePlan.ts`, `src/world/castleDrawing.ts`, `src/world/world.ts` (structure lookup);
  - `src/air/planes.ts`, `src/ui/mapMarkers.ts`;
  - the teleport and spot lists in `main.ts` and `port.ts`, and the about text.
- Test: `src/region/noPlaceInEngine.test.ts`, plus the existing tests

**Interfaces:**
- Extends `Region` with:
  - `pubs?`, `drinks?`, `fares?`, `buses?: { times: number[]; encounters: string[] }`;
  - `text?: { loading: Record<string, string[]>; about: Record<string, string>; second?: Record<string, string>; dialogue: Dialogue }`;
  - `spots?: { name: string; x: number; z: number }[]`, `carPound?: { x: number; z: number; heading: number }`;
  - `structures?: Record<string, { plan?: CastlePlan; towers?: Tower[] }>`;
  - `barbedWire?: number[]`;
  - `airfield?: { name: string; at: { x: number; z: number; heading: number }; circuit: { x: number; z: number }[] }`.
- Consumes: `region()` from Task 1.

- [ ] **Step 1:** Write the test `the engine names no place`.
  - It reads every non-test `.ts` under `src/`, strips the comments, and asserts that none of these appear:
    `Harlech|Llanbedr|Porthmadog|Barmouth|Bermo|Penrhyn|Maentwrog|Dyffryn|Talsarnau|Llandanwg|Ynys|Rhinog|Dewi|Castell `.
  - It also asserts that no OSM way id from the inventory (the 4 pub ids, `331141224`, `969279611`, `71230319`)
    appears in them.
- [ ] **Step 2:** Run it; it fails, listing the files.
- [ ] **Step 3:** Move each table into the pack unchanged. The engine reads `region().…` and does nothing where a
  field is absent (no pubs, no buses, no castle plan).
- [ ] **Step 4:** Run the test (green, apart from Dewi, which Task 6 handles; mark that part `todo` until then),
  the full vitest, tsc, and the bake's sha list against the baseline.
- [ ] **Step 5:** Commit `Regions: Ardudwy's places, services, text and castle move into its pack`.

### Task 5: The region's look (class B)

**Files:**
- Modify:
  - `src/world/buildings.ts` (`PAINTS`), `src/world/facades.ts` (`DOOR_COLOURS`, `STEP_COLOUR`);
  - `src/world/terraces.ts` (`HOUSE`, `HOUSE_DEPTH`), `src/world/districts.ts` (`UPPER_TOWN` and the split rule);
  - `src/world/world.ts` (backdrop bands), `src/world/materials.ts` (`LOOKS` photos);
  - `src/ui/minimap.ts` (`BIG_RANGE_MAX` from the bounds).
- Create: `regions/gogledd-cymru/content/look.ts`
- Test: `src/region/look.test.ts`

**Interfaces:**
- Extends `Region` with `look?: { paints: number[]; doors: number[]; step: number; terraceHouse: { width: number; depth: number }; districts?: { splitAbove: number; upper: string; lower: string }; backdrop: number[]; materials: Partial<Record<Look, string>> }`.
- The engine's own defaults are today's values.

- [ ] **Step 1:** Write the test `a region without a look gets the engine's defaults, and Gogledd Cymru's is today's`. It checks:
  - paints, terrace width 5.5 and `UPPER_TOWN` 35 for the pack;
  - for a bare region: no town split, so `districtOf` gives the town's own name.
- [ ] **Step 2:** Run it; it fails.
- [ ] **Step 3:** Implement. Constants become functions of `region()`.
- [ ] **Step 4:** Run the full suites and compare the bake's sha list to the baseline.
- [ ] **Step 5:** Commit `Regions: houses, doors, districts and the backdrop take the region's look`.

### Task 6: Characters and private zones as hooks (class C)

**Files:**
- Create:
  - `src/region/characters.ts`, the shared engine for named characters: spawn, steer, talk, the map marker;
  - `src/region/zones.ts`, the shared engine for private zones: the zone test, the gate state machine, warnings, the key;
  - `regions/gogledd-cymru/content/dewi.ts` and `regions/gogledd-cymru/content/reservoir.ts`.
- Modify:
  - `src/main.ts` and `src/shared/port.ts`: remove their copies and call the shared modules;
  - `src/game/talk.ts`, `src/npc/human.ts` (the `hairy` look becomes the character's `look`);
  - `src/npc/dewi.ts` (moves to the pack), `src/world/publicLand.ts`.
- Test: `src/region/characters.test.ts`, `src/region/zones.test.ts`, plus the existing Dewi and reservoir tests

**Interfaces:**
- Extends `Region` with:
  - `characters?: Character[]`, where `type Character = { name: string; scale: number; speed: number; look: Partial<Dress>; haunts: { x: number; z: number; r: number }[]; talk(ctx: TalkContext): TalkResult; steer?(c: CharacterState, ctx: SteerContext): void }`;
  - `privateZones?: PrivateZone[]`, where `type PrivateZone = { water: number; gate: { x: number; z: number; half: number; wall: [number, number, number, number] }; keyHint: string; leftOpen: string }`.
- Produces:
  - `spawnCharacters(graph, seed): CharacterState[]` and `stepCharacters(states, dt, ctx)`;
  - `zonesOf(world): { inside(x: number, z: number): boolean; gates: GateState[] }`.

- [ ] **Step 1:** Write the tests.
  - `a character the region names spawns, keeps to its haunts and talks by its own hook` (a test region with one character).
  - `with no characters, nothing spawns`.
  - `a private zone's gate unlocks only with the key, and warns when left open`.
  - `port.ts and main.ts give the same zone answer`: call the shared module through `port.ts`'s exported functions and through `main`'s wiring helper.
- [ ] **Step 2:** Run them; they fail.
- [ ] **Step 3:** Implement. Dewi and the reservoir behave exactly as now; the existing tests pass unchanged.
- [ ] **Step 4:** The `noPlaceInEngine` test is fully green. Run the full suites, rebuild the native app, and
  compare the bake's sha list to the baseline.
- [ ] **Step 5:** Commit `Regions: characters (Dewi) and private zones (the reservoir) are the region's, through one engine`.

### Task 7: The starter kit and a test region

**Files:**
- Create: `pipeline/ardudwy_pipeline/starter.py` (`new-region`), `regions/test-dolgellau/` (generated, committed without its world)
- Modify:
  - `pipeline/ardudwy_pipeline/__main__.py` (`new-region`, and `refresh-osm --region`);
  - `src/region/active.ts` (`?region=`, an import map of the packs);
  - `src/main.ts`.
- Test: `pipeline/tests/test_starter.py`, `src/region/active.test.ts`

**Interfaces:**
- Produces:
  - `new_region(region_id: str, bounds: tuple[int, int, int, int], origin: tuple[int, int] | None, root: Path) -> Path`;
  - `regionFrom(search: string): Region`, which falls back to the default and warns.

- [ ] **Step 1:** Write the tests.
  - `test_a_new_region_has_its_box_as_one_detailed_area_and_lidar_for_wales`: in Wales the sources are the Welsh
    COG windows; in England they are the Environment Agency's. The origin is the box's south-west corner rounded
    to 100 m, unless one is given.
  - `test_a_region_id_must_be_lower_case_letters_digits_and_dashes`.
  - `an unknown region in the address falls back to the default`.
- [ ] **Step 2:** Run them; they fail.
- [ ] **Step 3:** Implement.
  - Generate `test-dolgellau` with bounds `[271500, 317000, 274000, 319000]` (Dolgellau, 2.5 × 2 km).
  - Run `refresh-osm --region test-dolgellau` and `build --region test-dolgellau`.
- [ ] **Step 4:** Serve with vite on 5174, open `/?region=test-dolgellau` headless, walk and drive for 30 s, and
  screenshot. Expect the ground, buildings and roads, with no castle, pubs or Dewi, and no console errors.
- [ ] **Step 5:** Commit `Regions: a starter kit (new-region), and a test region built from it alone`.

### Task 8: Done when

- [ ] **Step 1:** Rebuild Gogledd Cymru: `build --region gogledd-cymru`, then capture, bake, native, rsync and
  codesign. The bake's sha list must equal the Task 0 baseline.
- [ ] **Step 2:** Take the fixed shot list again, web and native. Compare it with `baseline-shots/` by eye and by
  image difference: ffmpeg `-lavfi psnr`, where PSNR > 40 dB counts as identical.
- [ ] **Step 3:** Ledger `Task 8: complete`, then go on to the Phase 2 design.
