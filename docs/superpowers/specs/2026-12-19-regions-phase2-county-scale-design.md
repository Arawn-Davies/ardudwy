# Phase 2: a map the size of a county

> **Status, 2026-12-25:** Built (#37), and carrying maps three times this size since. The Switch's budgets here have never been measured on a console.

Phase 2 of `2026-12-15-regions-toolkit-roadmap.md`. Gogledd Cymru is about 6,200 km², 18 times today's
342 km² of detailed tiles (5,221 tiles of 256 m). At today's density that is about 18 GB of world for the web and
20 GB baked for the native ports. This phase makes the engine carry a map that size, before Phase 3 fills it.

## What breaks at county size (survey, 2026-12-19)

**Loaded whole at start, and kept:**

| File | Size today | Read by | ×18 |
|---|---|---|---|
| `floor.bin` (2 m floor grid) | 174 MB | native, in RAM | 3.1 GB |
| `solids.bin` (collision footprints) | 69 MB, 1.9 M | native; plus JS indices in a 565 MB QuickJS heap | 1.2 GB |
| `coarse.bin` and cover | 50 MB (88 MB decoded) | web | 0.9 GB |
| `pack.json` (mesh units) | 25 MB, 32 k units | native | 450 MB |
| trees and bushes | 25 MB | both | 450 MB |
| `decks.json` | 10 MB | native | 180 MB |
| roads, buildings, barriers | 6, 3–4, 2.4 MB | both | about 220 MB |

Built over the whole map from those: the walk graph, traffic, obstacle indices, bridge and road indices, and the
minimap raster.

**Every frame:**
- `world.ts` scans every tile.
- `chunks.ts` scans every chunk twice.
- The native `app.cpp` scans every pack unit.

**Precision:**
- Roads, buildings and barriers on the web, and every native mesh, are drawn in absolute world coordinates in
  32-bit floats, with no camera-relative path.
- At 40–130 km from the origin, a float32 step is 4–8 mm: visible as vertex jitter and shimmering shadows.

## The design

**1. Sectors.** The map is cut into sectors of 16 × 16 tiles (4,096 m square). Everything whole-map today is
written per sector by the pipeline and the bake:
- the coarse heights and cover;
- roads, buildings, barriers, water, trees and bushes;
- the native floor grid, solids, decks and pack units.

`manifest.json` lists the sectors (each its files and box), not every tile. A sector's tiles are listed in the
sector's own small index.

**2. Streaming by sector, on both sides.**
- **What's loaded:** the sectors within a radius of the player (two sectors' reach), with a margin before
  they're dropped.
- **Behaviour:** within those sectors, everything streams as it does today, by tile and chunk.
- **Whole-map structures:** each becomes the union of the loaded sectors' parts. Obstacle indices, the walk graph,
  traffic, the road index and the bridge index each add and remove a sector's part as it comes and goes.
  - Traffic and pedestrians already live only near you.
  - Trains need the whole line: `railway.json` stays whole (one line, small).
- **The far distance:** beyond the loaded sectors, the backdrop and a new 16 m level, kept for the whole region
  (16 m over 6,200 km² is 24 M samples, 48 MB).
- **Per-frame work:** proportional to what's loaded, never to the map. The tile and chunk scans go through a
  sector index.

**3. A moving render origin.**
- **Web:** every mesh built in world coordinates (roads, buildings, barriers, trees, decks) is built relative to
  its chunk's corner, and placed there. Three.js already forms model-view matrices in float64, so drawing becomes
  camera-relative.
- **Native:** meshes keep their positions relative to their own origin (as packed). The host passes each mesh's
  model matrix with the camera's position taken out, computed in double. The shader sees small numbers only.
- **Unchanged:** game state (positions, collision, physics) stays in world metres, in float64 in JS. The data's
  world origin stays fixed.

**4. Budgets, checked in CI.**
- A size budget per sector file and per tile, and a memory budget per platform for the loaded radius:
  - web: 1.5 GB JS heap;
  - Mac/PC: 2 GB;
  - Switch: 1.2 GB, so the Switch's loaded radius is smaller.
- A check in CI fails a build whose sectors exceed their budget.
- A bench run (`--bench`, a scripted flight) records frame time and memory at each point of a route across the map.

**5. The Switch.**
- Packs ship per region and are read from the SD card.
- Beyond the towns its tiles are 2 m (call taken for the owner, 2026-12-19). The bake writes the Switch's pack
  with the coarser tiles.

## Order of work (each step checked before the next)

1. **Sector index for the per-frame scans.** Today's data is unchanged, so nothing visible may change: the bake
   gate stays byte-identical, and shots and bench match.
2. **The render origin.** Web chunk-local meshes, then native camera-relative model matrices. Checked by shots
   (identical by eye), a jitter test far from the origin (a synthetic region 100 km out), and the bench.
3. **Sectors in the pipeline and the bake.** The files are split, and the manifest lists sectors. The loaders
   read sectors but still load all of them, so the game is the same: shots and bench match.
4. **Streaming by sector:** load and drop by radius; whole-map indices become per-sector unions. Checked by
   flying the length of today's map (bench: memory flat with distance), and by driving and walking regressions
   (bridges, doors, the walk graph across sector edges).
5. **The 16 m far level, budgets and the CI check.**
6. **The Switch's pack** (2 m beyond the towns) and its loaded radius.

## Done when (the roadmap's, and what proves it before Phase 3 has the land)

- **A long flight.** A flight across a test region the size of Gwynedd holds the frame rate on the web, the Mac
  and the Switch, with no gaps in the ground and no shaking at the far edges.
  - The test region is terrain-only, from the starter kit: Welsh LiDAR over Gwynedd's box. Phase 3 fills it with
    the towns.
  - Memory stays flat with distance flown.
- **Ardudwy unchanged:** its regression shots match.
- **The bridges and doors drive-tested again** (the bridge drive test, the door ledge survey) across sector edges.
