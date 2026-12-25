# Phase 2 step 5b: the 16 m far level

> **Status, 2026-12-25:** Done (#37), 2026-12-21. Its boxes were never ticked as the work went in.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan
> task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the ground for the whole region is held at 16 m only. Its 4 m heights and 8 m stand-ins are held only in
the loaded sectors, so a county's ground fits in memory and in a frame.

**Architecture:**
- **Pipeline:** writes a whole-region 16 m level (`far.bin`, and `far_cover.bin` for its land cover).
- **Each sector:** carries its tiles' 4 m `coarse.bin` and `coarse_cover.bin`, with a `tiles.json` saying which
  tiles they are and in what order.
- **The web game:**
  - draws every tile's 16 m stand-in in one batch;
  - adds the 8 m stand-ins and the 4 m heights of the held sectors' tiles as they come;
  - hides a tile's 16 m stand-in while its 8 m one is held.
- **Ground height and land cover:** fall back from 4 m to 16 m outside the held sectors.
- **Native:** the bake holds every sector, so its output is unchanged.

**Tech Stack:** Python pipeline (Docker), TypeScript/three.js (`src/world/world.ts`), vitest, pytest.

**Spec:** `docs/superpowers/specs/2026-12-19-regions-phase2-county-scale-design.md`. See "The far distance" and
order-of-work step 5.

## Global Constraints

- "beyond the loaded sectors, the backdrop and a new 16 m level, kept for the whole region (16 m over 6,200 km² is
  24 M samples, 48 MB)".
- **Byte-identical bake:** a world with every sector held looks and measures as today. The native bake (`ports/bake.sh`)
  must stay byte-identical.
- **No change to the 1 m tiles or the backdrop.**
- **Same height encoding as `coarse.bin`:** u16 per sample, the manifest's `height` scale and offset.

## Review Focus

- **A tile on a sector's edge.** Each tile goes in exactly one sector, by its origin. Its 8 m stand-in and 4 m
  heights come and go with that sector, with no gap and no doubled ground.
- **Ground height asked of a place outside the held sectors** (an aircraft far out, the map): the 16 m height, never
  undefined, and never the sea where there's land.
- **A sector dropped while you're on a fine tile in it:** can't happen. Fine tiles load within 1,200 m and sectors
  are held to 4 km. Assert it: a fine tile is fetched only where 4 m heights are held.
- **The batch of 16 m stand-ins:** one draw for all of them. A tile's 16 m stand-in is hidden only while its 8 m one
  is drawn.
- **An older world without `far.bin`:** today's behaviour (whole `coarse.bin`).

---

### Task 1: Pipeline — far.bin and each sector's coarse

**Files:**
- Modify: `pipeline/ardudwy_pipeline/sectors.py`
- Test: `pipeline/tests/test_sectors.py`

**Interfaces:**
- Produces:
  - `far.bin`: 17×17 u16 per tile, in manifest tile order. Each value is the tile's `coarse.bin` sample at every
    4th row and column.
  - `far_cover.bin`: 17×17 u8 per tile, from `coarse_cover.bin` (33×33) at every 2nd.
  - The manifest's `far`: `{"file": "far.bin", "samples": 17, "cover": {"file": "far_cover.bin", "samples": 17}}`.
  - Per sector: `sectors/<k>/tiles.json`, `{"tiles": [[tx, tz], ...]}`, the tiles whose origin is in the sector, in
    manifest order.
  - Per sector: `sectors/<k>/coarse.bin` and `coarse_cover.bin`, those tiles' rows of the whole files, in that order.
  - `"coarse"` added to `sectors.layers`.

- [ ] **Step 1: tests**
  - `test_far_level_is_every_fourth_coarse_sample_of_every_tile`
  - `test_each_tile_in_one_sector_with_its_coarse_rows`. Covers a tile at the sector's edge, and a tile with no
    other layers in the sector, which still gets a sector.
  - `test_no_coarse_no_far`. A world without `coarse.bin` gets neither.
- [ ] **Step 2:** run them, and watch them fail.
- [ ] **Step 3:** implement in `write_sectors`.
- [ ] **Step 4:** `docker compose run --rm pipeline pytest pipeline/tests -q`. All pass.
- [ ] **Step 5:** run `sectors` for both regions. Check that the budgets still hold. Commit.

### Task 2: Web — the 16 m level, and 4 m by sector

**Files:**
- Modify: `src/world/world.ts`
- Modify: `src/world/manifest.ts` (the `far` field)
- Test: `src/world/world.test.ts` (or a new `farLevel.test.ts`)

**Interfaces:**
- Consumes: Task 1's files.
- Produces: no new exports.
  - `groundHeight`, `coverAt` and `tileReady` keep their signatures.
  - The scene has `tile:far` (the batch) and `tile:coarse` (the held sectors' batch). When every sector is held,
    `tile:coarse` is the same as today's.

- [ ] **Step 1: tests**, on a small in-memory world (the existing world tests' style):
  - with every sector held, the coarse stand-ins and heights are those of today's whole `coarse.bin`;
  - with one sector held, `groundHeight` outside it is the 16 m bilinear height;
  - a tile's 16 m stand-in is hidden only while its sector is held;
  - fine tiles are fetched only within the held sectors.
- [ ] **Step 2:** run them, and watch them fail.
- [ ] **Step 3: implement.**
  - Load `far.bin` at start, then build and batch the 16 m stand-ins.
  - `fetchSector` also reads `coarse.bin` and `tiles.json`.
  - `layout()` rebuilds the `tile:coarse` batch from the held tiles. Each tile's geometry is cached while its
    sector is held.
  - `tileSurface` falls back to the 16 m heights, and `coverAt` to the 16 m cover.
- [ ] **Step 4:**
  - the full vitest suite and tsc;
  - the bake, byte-identical against `main`'s (the gate);
  - the headless stream run (Harlech → Bala → Harlech) and the heap at Harlech;
  - the contact sheet and a far view (Moelwynion from the sea).
- [ ] **Step 5:** commit.
