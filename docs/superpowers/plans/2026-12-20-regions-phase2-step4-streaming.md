# Phase 2, step 4: streaming by sector

> **Status, 2026-12-25:** Done (#37), 2026-12-21.

**Spec:** `docs/superpowers/specs/2026-12-19-regions-phase2-county-scale-design.md` (step 4).

**Before this step (done):**
- The per-frame scans look only at what's near (`ChunkList`, native unit index).
- Meshes are drawn camera-relative on the web and natively.
- The world is written in 4 km sectors, and the game reads its layers from them, merging them by their place in
  the map's list (`9bb23b2`).

**Goal:** the game holds only the sectors near you. Memory and per-frame work stay flat however big the map is.

## Global constraints

- **Nothing changes in play** on today's map. With a loading radius that covers the whole of today's map, the bake
  stays byte-identical. With a small radius, the shots near you match.
- Every change is test-first. The drive test (`scripts/headless/drive-bridges.js`) and the door survey run again
  at the end.

## Tasks

### 1. A sector set: which sectors are wanted, as you move

**What it does:**
- `src/world/sectors.ts`: `sectorsWanted(x, z, radius, list)` gives the sectors whose square comes within `radius`
  of (x, z).
- A `SectorSet` keeps what's loaded and says what to fetch and what to drop, with a margin (drop at radius + 1
  sector), so moving back and forth along an edge doesn't thrash.

**Tests:**
- Walking a line asks for each sector once and drops each once.
- A teleport swaps the set.

### 2. The world's layers by sector

**What changes:**
- `world.ts` keeps each loaded sector's items: roads, water, buildings, barriers, trees and bushes.
- `world.roads`, `world.buildings`, `world.barriers`, `world.water` and `world.trees` become the merged lists of the
  loaded sectors, rebuilt as sectors come and go, in the map's order (by place).
- The chunks a sector makes are added as it loads and spliced out as it's dropped. `ChunkList` already handles both.
- `world.solid`, `solidTops` and `solidBottoms` follow the loaded sectors. A version number tells users to
  rebuild their indices.
- **Bridges:**
  - The road bridges' decks and the "level ways under them" index are built from the loaded sectors' roads.
  - A bridge is whole in every sector it touches, so a deck is never half there.
- `update(x, z)` drives the `SectorSet` from the camera.

**Tests:**
- Over a two-sector fixture: with only one sector loaded, only its roads and buildings exist, and its chunks are in
  `chunks`. Moving across adds the next sector and, past the margin, drops the first.
- Byte identity: the bake with a radius covering everything is identical.

### 3. The game's whole-map structures as unions (`main.ts`)

The whole-map structures (`obstacles`, `groundedIndex`, `spans`, `airTops`, the walk graph, traffic's drive graph,
the road index, lamps, pubs' signs) are rebuilt when the world's solid version or its road version changes. They
must not be rebuilt every frame: they're rebuilt when a sector comes or goes, and then only for what changed.
- **First cut:** rebuild them whole when the version changes. A sector arriving is rare: about every 4 km of travel.
- **Walk graph and traffic:** built from the loaded roads. Pedestrians and traffic off the loaded sectors are removed
  as they are today when far away.
- **Test:** a headless walk and a drive across a sector edge, with no snapping, no stuck pedestrians, and the walk
  graph joined across the edge.

### 4. Native

**The bake writes per sector:**
- `floor.bin` (the 2 m grid), by sector;
- `solids.bin`, by sector;
- `decks.json`, by sector;
- `roads-public.json`, by sector.

**The host and `port.ts` load and drop them with the same `SectorSet` radius.**
- `pack.bin`'s units are already streamed.
- The coarse stand-ins in `pack.json` go into the sector index, as the chunks did, so the per-frame scan is only
  of what's near.

**Tests:**
- Native shots match.
- A native bench flight records memory flat with distance.

### 5. Proof

- Fly the length of today's map, web and native, logging memory and frame time: memory flat, frame time steady.
- Run the bridge drive test and the door survey again.
