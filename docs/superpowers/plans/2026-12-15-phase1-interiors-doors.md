# Phase 1: interiors and doors

> **Status, 2026-12-25:** Done (#26), 2026-12-15.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix every door and interior fault the door sheet found, both games, with the door sheet as a tool that proves it.

**Spec:** docs/superpowers/specs/2026-12-15-models-interiors-handling-design.md (phase 1, findings 1 to 5)

## Global constraints

- Both games share the fix: the change goes in the shared code (`src/world`, `src/shared/port.ts`), not in
  one game.
- Every task's gates:
  - `npm test` passes, including the baked castle sweep;
  - the Mac, Linux and Switch builds pass;
  - the door sheet and the contact sheet are taken before and after and looked at.
- Each fix comes with a test that failed first.

## Review focus

- Doors on steep streets: the floor 2 m or more above the street, and below it.
- Doors that open onto a slope down into the house.
- Long thin buildings, and buildings with many corners.
- Buildings of three storeys or more.
- The camera in a small room.

### Task 1: the door sheet as a tool

`ports/desktop/doorsheet.sh OUT_DIR` takes three shots at each door in a fixed sample (`ports/doors.json`): outside
facing the door, inside after E, and inside facing back out. It does this in both games and writes
`OUT_DIR/index.html`, a sheet with web and native side by side for each door.
- The sample is the seven doors of 2026-12-15 plus a steep-street door and a three-storey building.
- A web run that catches the loading screen is retried, and E is pressed only after loading.

### Task 2: the floor and the steps up to the door

**Ruling (2026-12-15):** the slab was the symptom. `floorLevel` puts a floor at the building's highest ground (so
it's never buried), but its height was still measured from its lowest ground: on a slope the uphill wall was half
buried and the rooms had no headroom (4029 of 8203 buildings with doors had under 2.3 m from floor to eaves;
building -1389 had none). So a building is measured up from its floor (`storeys.ts buildingOnFloor`, applied
where the world loads them and written so by the bake, so both games share it), and only then do the steps
come in. Cost if wrong: taller buildings on slopes than mapped; the downhill side shows the storey a house on a
slope has, which is what the real ones do.

- `buildingOnFloor(b, ground)`: `top` raised by the floor's height over the base, `floor` kept; `roofOf` keeps
  2.4 m of wall above the floor. Leaves 14 of 8203 under 2.3 m (all mapped under 2.6 m tall).
- `facades.ts doorSteps(b, ground)`: a flight out from the door, treads 0.28 m, risers at most 0.2 m, as many as
  the height needs; each tread drawn closed (front, sides, top) and solid (a block from the ground to its top).
- Tests:
  - a 1.4 m rise makes 7 treads of 0.2 m, out from the wall; none at street level; every side face present;
  - a walker climbs them to the sill (port);
  - a building on a slope keeps its mapped height above its floor; a low one keeps a room's height of wall.

### Task 3: rooms with all their walls and a ceiling

First the cause: test `buildInterior` on the sample's terraces and shop, and on every Harlech building with a
door. Every wall of the footprint must be lined up to the ceiling, the ceiling must cover the footprint, and
nothing may stand outside the building. Then the fix, and the camera kept inside the room.
- Tests:
  - those properties for every Harlech building with a door;
  - the camera stays under the ceiling and inside the walls.

### Task 4: no room showing outside its building

Rooms (and the web's glimpses) lie entirely inside the building's own walls and under its roof. This is
covered by Task 3's test across every building, and by the Lion Hotel's outside shot.

### Task 5: one name per pub

A pub's game name (`items/pubs.ts`) is the one shown everywhere: inside, on the map, and in the place hint.
- Test: the Lion Hotel's building is called Yr Hebog everywhere it's named.

### Task 6: keys named in the messages too

The ports' indoor messages ("E at the door to leave", "press C to order") name the keys you're using, as the
hints already do (keyedHint). They pass through the same relabelling, both ways.
- Test: on a keyboard they say E; on a controller, Y.

### Task 7: Llanbedr airfield named

On the airfield the place line said "Near Llandanwg" and the maps didn't name it. The pipeline keeps OSM's
`aeroway=aerodrome` outline as a named area (the place line) and its middle as a place (the maps), and the maps
rank it with the villages, named at every zoom (`districts.ts placeRank`, mirrored in app.cpp).
- Tests: the pipeline's area and place; the place line on and off the field; the rank.

### Final

A fresh review of the whole phase, then fixes and review again until clean. Then the gates, screenshots, and
the PR.

## Rulings during the work (2026-12-15)

- **Steps capped at 12 (2.4 m).** A floor stands at its highest ground, but no more than a flight of 12 steps above
  the street at its door; on steeper plots the ground behind rises above the floor (a back wall holding the hill).
  Each step stands on the ground under it, and a flight ends where it meets rising ground. Cost if wrong: on very
  steep plots the hill shows inside the back of the room.
- **The sea's edge is the drawn sea's.** Cars stop where the ground's below the sea's surface (it was 0.25 m below
  it, which let cars sit on the drawn water on beaches). Cost if wrong: some beach and morfa ground between 0.15
  and 0.4 m is no longer drivable.
- **Aircraft judge water at the sea's usual level.** A storm surge over the runway doesn't ditch an aircraft
  rolling through it; landing in, or rolling into, the sea, a lake or a river does.
- **Terraces split from kinds of home, and from `building=yes` rows in a street.** A `yes` row is split only in a
  street, two storeys or more and 5 to 12.5 m deep. A street is six houses' worth or more with their middles within
  35 m of the row's footprint, each building counting as the houses a row of its length holds (a shed or a detached
  house is one); the row's own houses don't count. So Penyrhwylfa's estate, recovered from LiDAR as a few long rows
  (one 60 m by 12.2 m, the depth taking in back extensions), is split, and a long range alone in a field is not.
  Across the map 416 `yes` rows split, 204 more than counting buildings by their middles; 11 of those new ones stand
  over 800 m from any named place. Cost if wrong: those, if they're farm ranges, are drawn as houses.
- **E at a door is the door,** not a passing traffic car (a car is taken only if nearer than the door).
- **The castle's drums are drawing only.** The towers are drawn round (castleDrawing.ts) over the survey's square
  cells, which stay what's solid: the drum's edge and the cells differ by up to half a metre. Cost if wrong: at a
  drum's foot you can stand a hand's width inside its drawn wall.
- **The tug takes the straight way.** It tows to the runway's end in a straight line, past whatever's parked. Cost
  if wrong: an airliner towed through another one.
- **A phone is told by its main pointer, or its browser.** The touch controls show when the main pointer is
  touch, or there are touch points and a phone's user agent; any screen touched before that gets them then. (It
  was "no fine pointer anywhere", and Chrome on many Android phones reports one.) Cost if wrong: a touchscreen
  laptop whose screen is tapped shows the controls over the game.
- **The native departure boards stand where they are.** Drawn on a 2.4 by 1.2 m plane facing across the line (the
  web board's, `boardSpots`' facing), the face toward you each the right way round, not as a flat panel on the
  screen turned to the camera. They're drawn over the scene, without its depth (as the panel was). Cost if wrong:
  a board shows through a building in front of it.
- **The ballast lies at the line's own height across its width.** Taking each edge's own ground lifted it over the
  rails by the platforms; on a slope across the line its low edge stands a little proud of the ground instead.
