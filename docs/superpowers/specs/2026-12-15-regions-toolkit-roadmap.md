# Roadmap: a region toolkit, Gogledd Cymru, then Leicestershire

First written 2026-12-15 as a plan; brought up to date 2026-12-25. Each phase has its own design and plan. This document
fixes the direction, the order and the open decisions.

## Where it stands (2026-12-25)

| Phase | State |
|---|---|
| 1. The toolkit | **Done.** The engine names no place (a test enforces it), and the starter kit makes a playable region from national data |
| 2. A map the size of a county | **Done** on the web and the desktop: sectors, a far level, camera-relative drawing. **Not measured on a Switch** |
| 3. Gogledd Cymru | **The land is done:** all six counties, 139,025 tiles. **Not done:** most towns' own life, most landmarks, and most railways beyond the Cambrian Coast line |
| 4. Leicestershire | **The land is done,** with the Clock Tower and the city's house styles. **Not done:** its other landmarks, its railways' services and its buses |
| One map (added 2026-12-24) | **Done on the desktop:** Y Gororau (Powys, Shropshire, Chester) built, and Leicestershire joined on by the A5. **Not done:** the web, the Switch, and rules by place |
| 5. More places | Glasgow and the lower Clyde later (below) |

What's next, in order, is in [the handoff](../../handoff.md#what-to-do-next).

**Two things changed from the plan below.** Leicestershire was to be a separate map reached only by air. That's still how
the browser does it, but the owner chose one whole map instead (`2026-12-24-one-map-design.md`), and the desktop game has
it. And `world.toml` became each region's `region.toml`.

## Why

The owner wants three things, in order:

1. **Gogledd Cymru (North Wales), the first end goal.** For now, Gwynedd and Sir Ddinbych (Denbighshire),
   plus the north coast towns named below, and Ynys Môn (Anglesey). 1 m LiDAR terrain, towns and landmarks, and the same interaction
   as Ardudwy. The owner's reference is the county boundary in `gwynedd.png` (2026-12-15).
2. **Leicester and Leicestershire.** A second, separate map, reached by flying out east from Gwynedd. It's
   cut off from Wales the way North Yankton is from Los Santos: you leave one map and arrive in the other.
3. **A toolkit.** The engine scriptable enough that a new city or county is a matter of configuration, data and
   scripts, not changes to the engine.

## Where the game was when this was planned (2026-12-15)

- **The map.**
  - It is one region: the Ardudwy coast, Llanbedr to Porthmadog.
  - The world origin is fixed at E 258100, N 331250 (`pipeline/world.toml`).
  - There are 1,310 detailed tiles of 256 m, about 86 km² at 1 m, plus a 100 m backdrop.
  - The world takes 217 MB (`public/world`), about 2.5 MB/km².
- **Data.** Welsh Government 1 m LiDAR, read as windows of the national cloud-optimised GeoTIFFs
  (`pipeline/sources.toml`), plus OS Terrain 50 and OpenStreetMap, all under open licences.
- **What is already general:**
  - the pipeline (terrain, cover, buildings, roofs, roads, barriers, water, railway, vegetation, places);
  - streaming by tile;
  - the native ports, which bake the same world and run the same game logic (`src/shared/port.ts` in QuickJS).
- **What is tied to the place.** 25 non-test source files name the place or hold its content:
  - the castle plan and drawing;
  - the airfield and planes;
  - pubs and dealers, Dewi, and dialogue;
  - bus and train services;
  - districts, terraces and facades;
  - start views, the loading screen and map markers;
  - public land and the reservoir.

  The engine and the content are mixed together.

## Phases

### Phase 1: the toolkit (before any new land)

Split the engine from the content, so that Ardudwy becomes the first region pack.

- **A region pack:** `regions/<id>/`. Each pack holds:
  - `region.toml`: name and languages, origin and bounds, tile size, detail areas, and neighbours with how
    you travel to them;
  - `sources.toml`: its datasets, as now;
  - authored data: castle plans, mooring lists, views, timetables, fares, districts, place names, dialogue;
  - `scripts/`: the region's own behaviour, written against a script API.
- **A script API** (TypeScript, run by the browser and by QuickJS natively, as `port.ts` is today). Regions
  register:
  - places and landmarks (authored models, such as a castle plan, or procedural ones with parameters);
  - services (bus, train, ferry, flight timetables on the networks the pipeline extracts);
  - characters and dialogue;
  - shops, pubs and jobs;
  - vehicles and where they're found;
  - events (markets, matches, weather);
  - the region's look: materials, facade styles by district, roof styles, signage language.

  The engine calls them; it names no place itself. The API is versioned, and the native ports bundle each
  region's scripts with its world.
- **The pipeline**, run per region: `pipeline build --region gwynedd`.
  - Everything in it already takes a config; what's left is moving the constants that are really Ardudwy's
    (heights, cover classes and so on) into `region.toml`.
- **A starter kit:** `toolkit new-region <id> --bounds …` writes a pack whose terrain, buildings, roads and
  water come straight from the national data. That gives a plain but complete, walkable map with no hand work,
  which hand work then improves.
- **Done when:** Ardudwy builds as `regions/ardudwy` with no change to what you see (the regression shots,
  web and native, identical to `main`), and a throwaway test region elsewhere builds and plays from the
  starter kit alone.

### Phase 2: a map the size of a county

Gwynedd is about 2,550 km², 30 times today's map. At today's density that is about 6.4 GB.

- **Detail by distance, not by area:**
  - 1 m terrain everywhere it exists, built into tiles;
  - streaming fetches only what's near, as now, but with more levels (1 m, 2 m, 4 m, 16 m, then the backdrop),
    so the far mountains are always there and cheap.
  - Buildings, vegetation and clutter stream by chunk, as now.
- **A floating origin.** Positions are kept relative to a nearby origin that moves with the player.
  - 50 km from the origin, 32-bit floats are coarse enough to shake shadows and fight depth.
  - The world origin in the data stays fixed; the render origin moves.
- **Web delivery.**
  - Tiles are fetched on demand from the site, as now, with HTTP caching.
  - A size budget per tile, and a check in CI.
- **Native and Switch delivery.**
  - The Switch stays offline (owner, standing), so the whole region ships inside the game's data, read from
    the SD card.
  - Packs are split per region, so a region can be added without the others.
  - There is a memory budget per platform for the streaming radius.
- **Done when:**
  - a flight across all of Gwynedd holds the frame rate (web, Mac, Switch), with no gaps in the ground and no
    shaking at the far edges;
  - Ardudwy's regression shots are unchanged.

### Phase 3: Gogledd Cymru (Gwynedd and Sir Ddinbych first)

North Wales' land and life. This phase is the first end goal, before Leicestershire.

- **Named by the owner (2026-12-15), all in scope:**
  - Llyn Celyn, Llyn Tegid (Bala), Cadair Idris, Cwm Bychan, Cwm Nantcol, Maentwrog;
  - Abermaw (Barmouth), with its bridge over the Mawddach (added 2026-12-16);
  - Caernarfon, Bangor;
  - Conwy, Llandudno, Old Colwyn.
- **Added by the owner (2026-12-16): Ynys Môn (Anglesey), in scope.**
  - RAF Valley, a working military airfield: the home for the fast jets.
  - Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch, with its station and its long sign.
  - Caergybi (Holyhead), with its port and breakwater.
  - Ynys Môn is its own county, about 714 km², across the Menai Strait from Bangor. It joins over the two
    bridges (Pont y Borth and Pont Britannia), the A55 and the North Wales main line to Holyhead.
- **Boundary note:** Conwy, Llandudno and Old Colwyn are in Conwy County Borough, which lies between Gwynedd and
  Sir Ddinbych. Reaching them means building the north coast strip of Conwy County Borough too, and so the
  A55 corridor that joins it all.
  - The area to build is Gwynedd plus Sir Ddinbych plus that strip, not the two counties alone.
  - In Phase 2's sizing that is about 2,535 + 844 km² plus the strip.
- **Order:**
  - First, what adjoins today's map:
    - Cwm Bychan and Cwm Nantcol, inland of Llanbedr;
    - Maentwrog, up the Vale of Ffestiniog from Penrhyndeudraeth, along the A487 and A496;
    - Abermaw (Barmouth), south down the A496 and the Cambrian line past Dyffryn Ardudwy, with Barmouth
      Bridge across the Mawddach.
  - Then Llyn Tegid, Llyn Celyn and Cadair Idris.
  - Then the north coast: Caernarfon, Bangor, Conwy, Llandudno, Old Colwyn.
  - Then Ynys Môn, over the Menai bridges from Bangor: Llanfair PG, RAF Valley, Holyhead.

- **Terrain:** Welsh Government 1 m LiDAR (DTM and DSM) for the whole county, with the same pipeline.
  - Eryri (Snowdonia) at full detail is the hardest test of the streaming.
- **Towns:**
  - Caernarfon, Bangor, Pwllheli, Porthmadog (whole), Criccieth;
  - Blaenau Ffestiniog, Dolgellau, Bala, Barmouth, Tywyn, Llanberis, Beddgelert, Nefyn, Abersoch.

  Each gets streets, buildings, shops, pubs and people, the way Harlech has them.
- **Landmarks:**
  - Castles: Caernarfon, Criccieth, Dolbadarn, and Castell y Bere, each authored from a measured plan, as
    Harlech's is.
  - Mountains: Yr Wyddfa with its mountain railway, Cadair Idris, the Glyderau.
  - Also:
    - Portmeirion;
    - Dinorwig's slate quarries and Electric Mountain;
    - Llyn Tegid, Llyn Padarn and the reservoirs;
    - Barmouth Bridge;
    - the Menai Strait, with both bridges, Pont y Borth and Pont Britannia;
    - on Ynys Môn: RAF Valley, Holyhead's breakwater and South Stack, Beaumaris castle.
- **Networks:**
  - the whole Cambrian Coast line to Pwllheli and Machynlleth, with every real loop, using the signalling from
    the current work;
  - the Conwy Valley line at Blaenau;
  - the narrow-gauge railways (Ffestiniog, Welsh Highland, Talyllyn, Llanberis Lake, Snowdon Mountain), each
    with its own stock;
  - TrawsCymru and local buses;
  - the A487, A470, A499 and A496.
- **Interaction:** the same systems as Ardudwy (walking, driving, boats, trains, pubs, shops, work, the police),
  spread across the towns, Welsh first where the place is.
- **Done when:** each town and landmark has its regression shot, web and native, in the shot list.

### Phase 4: Leicester and Leicestershire, reached by air

(On the desktop, since 2026-12-24, reached by road as well: see the top of this document.)

A second region, `regions/leicestershire`, with no land joining it to Wales.

- **Getting there.**
  - Fly a plane east past Gwynedd's eastern edge: the screen fades, a short "flying east" scene plays, and
    you arrive on approach to East Midlands Airport, which is in Leicestershire.
  - Flying west past Leicestershire's western edge brings you back the same way, on approach to Llanbedr
    airfield.
  - Each region's `region.toml` names its neighbours, how you leave towards them, and where you arrive. That
    is the toolkit's general mechanism; nothing special-cased.
  - Your money, wanted level, owned vehicles and time of day carry across. A car doesn't; you arrive in the
    plane.
- **Data:**
  - Environment Agency National LiDAR Programme 1 m DTM and DSM, under OGL;
  - OS Terrain 50 for the backdrop;
  - OpenStreetMap for buildings, roads, rail and water.
- **The city and county:**
  - Leicester: the Clock Tower, the cathedral, the market, the stadiums, the National Space Centre, the
    universities, the Golden Mile;
  - Loughborough, Hinckley, Market Harborough, Melton Mowbray, Coalville;
  - Bradgate Park, Charnwood Forest, Rutland Water on the edge.
- **Networks:**
  - the Midland Main Line, four tracks through Leicester; the signalling has to handle more than two;
  - the Great Central heritage line;
  - the M1 and M69;
  - city buses.
- **English only:** the language follows the region (`region.toml`).
- **Done when:**
  - you can fly from Llanbedr to East Midlands Airport and back, on the web and natively;
  - every save made in either region loads where it was made.

### Phase 5: more places

With the toolkit, a new place is a new pack: the starter kit for the land, then authored landmarks, services
and characters. Anyone working on a pack never touches the engine. If a pack needs something new, it becomes a
script API addition, versioned and documented.

- **Glasgow and the lower Clyde (the owner, 2026-12-25), to the north:** Glasgow, Balloch, Helensburgh and round about.
  Not started, and not to be until the owner asks. To settle then: Scotland's LiDAR covers less than Wales's or
  England's and comes from another publisher; and how it joins the map, since Cumbria and the Borders lie between.

## Licences

- All the data named here is open: OGL (Welsh Government LiDAR, Environment Agency LiDAR, OS Terrain 50) or
  ODbL (OpenStreetMap). Each pack's attribution is listed and shown in the game, as now.
- Landmarks are modelled from measured descriptions and public-domain plans, never from anyone's copyrighted
  drawings (as for Harlech castle).
- Real places only; no copying of another game's maps, art or names. "North Yankton" describes only the way
  you travel between maps.

## Decisions for the owner when each phase starts

- **Phase 2:**
  - Whether the Switch carries all of Gwynedd at 1 m, or 2 m beyond the towns, to fit its storage and memory.
  - Whether the web game streams the county from one site, or each region from its own path.
- **Phase 3:**
  - Which towns come next, after the owner's list above.
  - How much of Conwy County Borough beyond the coast strip.
  - Ynys Môn's order inside the phase: after the north coast (as above), or sooner for RAF Valley.
- **Phase 4:**
  - The arrival: East Midlands Airport, or Leicester Airport at Stoughton (small aircraft).
  - Whether to support a car journey too (a "drive east" fade on the A5/A458), or flight only.

## What the current work keeps open for this

- The signalling (sections between loops) is written for any number of loops and roads, and for more tracks
  than two.
- Boats' moorings, the wind and the water look are data and parameters, not Ardudwy constants.
- The camera rule is pure and region-free.
