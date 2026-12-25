# Phase 3: Gogledd Cymru, implementation plan

> **Status, 2026-12-25:** The land is done: all six counties (#39, #40). Most towns' own life, landmarks and railways aren't.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan
> task-by-task.

**Goal:** the `gogledd-cymru` region grows from Ardudwy to the rest of North Wales in the roadmap's order. Its land
comes first, then its towns' life, its landmarks and its networks.

**Spec:** `docs/superpowers/specs/2026-12-15-regions-toolkit-roadmap.md` (Phase 3). The engine it relies on is
Phase 2's (`docs/superpowers/specs/2026-12-19-regions-phase2-county-scale-design.md`).

## Global Constraints

- **Order of work.** First what adjoins today's map. Then Llyn Tegid, Llyn Celyn and Cadair Idris. Then the north
  coast: Caernarfon, Bangor, Conwy, Llandudno and Old Colwyn.
- **Gwynedd and Sir Ddinbych first.** Conwy County Borough is built only as the north coast strip that reaches
  Conwy, Llandudno and Old Colwyn, and the A55 corridor that joins it all.
- **Welsh first** wherever the place is Welsh-speaking.
- **Budgets.** Every build passes `budgets`: native 2 GB, web 1.5 GB of heap, the Switch 1.2 GB.
- **No regressions.** Every task ends with:
  - the full suite;
  - the native bake, checked byte-identical for what didn't change;
  - the contact sheet and the door sheet;
  - the bridge drive;
  - the new places' shots, web and native.
- **Retried, never left.** Every download and every pipeline step runs resumable under `scripts/until-done.sh`.

## Review Focus

- **Seams between today's areas and the new ones:** no gap in the ground, no doubled roads.
- **Tiles across a sector edge** in the new areas: their 4 m ground, the far level, collisions.
- **The map's bounds growing** (the backdrop, the far level, the minimap): nothing anchored to the old box.
- **Overpass pieces at an area's edge:** a way crossing two pieces comes once, whole.
- **Place names** in the new towns, in Welsh and English.

---

### Task 1: The land. Cadair Idris and Dolgellau

- Add `[269000, 310500, 275500, 319500]` to `regions/gogledd-cymru/region.toml`'s areas. It covers Dolgellau town,
  Cadair Idris, Llyn Cau, and the A470 and A493 through them. Extend `bounds_n` to 310500.
- Add the DTM and DSM windows for that area to `sources.toml`, with their checksums.
- Refresh OSM in pieces, then run `fetch`, then `build`, each under `until-done.sh`.
- Rebake, then capture shots of Dolgellau's square and of Cadair Idris from Llyn Cau.

### Task 2: The land. The north coast

Add these areas, with their LiDAR windows:

| Area | Box |
|---|---|
| Caernarfon | `[246000, 360000, 251500, 365500]` |
| Bangor | `[255000, 369500, 261500, 374500]` |
| Conwy | `[276000, 375500, 280500, 379500]` |
| Llandudno | `[275500, 380000, 281500, 384500]` |
| Old Colwyn | `[284000, 376500, 289000, 380000]` |

Also add the A487 corridor from Porthmadog to Caernarfon, and the A55 from Bangor to Old Colwyn, each as a narrow
area along its line.

Then refresh OSM, `fetch`, `build` and rebake as in Task 1. Take shots of each town.

### Task 2b: Ynys Môn (Anglesey), the whole island (owner, 2026-12-20)

The whole island in Gogledd Cymru (one region: driven to over the Menai bridges), its LiDAR and OpenStreetMap:

| Area | Box |
|---|---|
| Ynys Môn | `[222000, 363000, 266000, 396000]` |

- Holyhead (Caergybi) and Holy Island, RAF Valley, Llanfairpwllgwyngyll, Menai Bridge, Beaumaris, Amlwch,
  Llangefni, Benllech, Rhosneigr: towns and places from the map, as the rest.
- RAF Valley's runways come in with the island's map. The arrival from another region names its airfield
  (Llanbedr) in the region's own config, not "the longest runway", so adding Valley doesn't move it.
- The Menai Suspension Bridge and the Britannia Bridge: driven across (the bridge drive covers them).
- Big area: built with the LiDAR roofs read in pieces (the county-scale fix).

### Task 2c: Sir Ddinbych (Denbighshire)

Its towns as areas: Rhyl `[298000, 378000, 304000, 383500]`, Prestatyn `[304000, 379000, 309000, 384500]`,
Denbigh `[302000, 363000, 308000, 369000]`, Ruthin `[309000, 355000, 315000, 361000]`, Llangollen
`[318000, 339000, 324500, 345000]`. Fetched after Anglesey's data, built with it in one build.

### Task 3: The towns' life

- Each new town gets its shops, pubs and people from the map, as Harlech's do.
- Its place names come from `refresh-places`.
- Check with a walk through each town (the headless walk), and the door sheet extended with a door from each town.

### Task 4: Networks

- The Cambrian Coast line to Pwllheli and Machynlleth, with every real loop: `refresh-railway`, its stations,
  signalling as today's.
- Buses on the A487, A470, A499 and A496.

### Task 5: Landmarks

Castles authored from measured plans, as Harlech's is:

- Caernarfon
- Criccieth
- Dolbadarn
- Castell y Bere

Also:

- Yr Wyddfa and its mountain railway
- Dinorwig
- Barmouth Bridge
- the Menai shore

Each one is its own task, with its own regression shot.
