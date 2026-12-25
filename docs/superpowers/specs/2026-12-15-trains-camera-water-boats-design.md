# Trains that pass properly, riding inside, a camera that stops at walls, water and boats

> **Status, 2026-12-25:** Built: trains (#30, #32); the camera, water and boats (#37).

## Why

The owner plays the game on the web and the native ports and found:

- Trains drive through each other.
- The railway has one track everywhere, even where the real line has two.
- Riding a train leaves you walking about under the carriage.
- The carriages have no inside and no passengers.
- The camera goes through walls.
- Cars can get onto water.
- The water looks flat and dull.
- There are no boats.

They want each of these fixed, working the same on the web and the native ports.

## What the survey found (2026-12-15)

**Track.** OpenStreetMap carries Network Rail's own references (`railway:track_ref`). Inside the map, the
Cambrian Line has exactly two passing loops, confirmed on aerial imagery (Esri World Imagery, zoom 18):

| Loop | OSM ways | Length | Track centres |
|---|---|---|---|
| Harlech, "Up Loop" / "Down Loop" | 240116812 / 240116811 | ≈363 m | ≈3.4 m apart |
| Porthmadog, "Up Loop" / "Down Loop" | 173464660 / 521007812 | ≈385 m | ≈3.4 m apart |

Porthmadog also has the "CE" siding (way 173464658, 380 m) off its west end. Every other station is single
track. The pipeline drops the second track of each loop on purpose (`pipeline/ardudwy_pipeline/railway.py`,
`chain()`); `test_a_passing_loop_doesnt_end_the_line` asserts that, and it changes.

**Trains.**
- About 17 trains run at once: one each way every game hour, and a run takes ≈14 game hours (the clock is
  2 real seconds a game minute).
- Nothing keeps them apart. Opposing trains meet about every 1–1.6 km, on single track.

**Riding.**
- Web: every frame the player is put back on the ground under the car, made visible again, and still walks
  with the movement keys (`main.ts` around 3088, `controls.respawn`).
- Native: the figure is hidden at about car-floor height, with no seat.
- The carriage (`buildTrainCar`) is a shell with no floor, seats, lights or passengers.

**Camera.**
- Only the web's on-foot camera pulls in, and only against building footprints, in 2D.
- Driving, flying, piloting, riding and every native camera only keep the end point above the ground.
- The native C++ uses whatever camera the shared script hands back, so one TypeScript function serves both.

**Water.**
- Swimming already exists (`swimFloor`, `swim` pose).
- Cars are already meant to be kept off water. The gaps:
  - the web never resets `lastDry` for a new or stolen car;
  - a lake counts as dry wherever the ground is more than 0.5 m above its outline's lowest point, though the
    water is drawn there (likely the reservoir);
  - natively the sea is drawn 0.2 m below the level the game uses.
- Both renderers draw water as a plain flat colour.
- There are no boats; the only boat-like thing is a "kayak" clutter prop.

## Decisions (owner, 2026-12-15)

- **Trains stay about hourly, and you never see two meet outside a loop.** Strict single-line working would
  allow only about one train each way a game day. So the rule is enforced wherever you could see it; trains
  out of sight run to the timetable without it. The alternatives were strict running everywhere, or a slower
  game clock.
- **Boats:**
  - a rowing boat on the reservoir;
  - motor boats and yachts in Porthmadog harbour;
  - dinghies on Harlech beach;
  - jet skis.

  Every one can be boarded and driven, rowed or sailed.

## Design

### 1. Two tracks where the real line has two

- **Pipeline.** `railway.py` keeps the loops and the CE siding.
  - `railway.json` gains `loops`: for each, the second road's points and where it leaves and rejoins the main
    line (`along` at each junction).
  - It also gains `sidings`: points only.
  - `line` stays the through route, so everything that reads it keeps working.
- **Railway model** (`src/world/railway.ts`).
  - Train position, `along`, stays on the main line.
  - Each train has a road: the main line, or loop k. `trackAt(railway, along, road)` gives the position on the
    road a train is on.
  - Between its junctions, a loop road's position at `along` is found by projecting onto the loop's own
    polyline, so a train switches road with no jump.
  - Down trains take the Down Loop and up trains the Up Loop, as on the real line.
- **Track.**
  - Ballast, rails and sleepers are built for every road, with the switches where they join.
  - The siding is track only; no train uses it.
  - The ports get it through the capture, like the rest of the track.
- **Platforms.**
  - `clearOfTrack` clears each platform from the road it serves (the nearer one), not from the main line.
  - Shelters, nameboards and departure boards go beside the platform they belong to.
  - At Harlech the two platforms face the two loop roads.

### 2. Trains never meet outside a loop where you could see it

A new pure module, `src/world/signalling.ts`, is used by `trainService` (so both the web and native run it).

- **Sections.** The line is cut into single-line sections between the loops (and the map's ends).
- **Same direction.** A train never closes to within 600 m of the train ahead in the same direction, on any
  section. It brakes to keep the gap, as a block signal would. This holds everywhere, seen or not.
- **Opposing trains.** Two trains heading towards each other on the same section, with no loop between them,
  conflict *if the stretch between them comes within sight*: within 2 km of the player along the line (the
  player's own train when riding).
  - In a conflict, one train is held. The one out of sight waits; if both are out of sight, the later service
    waits. The held train stops where it is, which is out of sight, so you never see it stop on open line.
  - A train in a loop waits there for the opposing train to clear the section ahead before leaving. That
    happens in sight, as it does on the real line.
- **Dispatch.** `dispatch` doesn't place a train mid-run where it would start in conflict in sight; that
  service is placed further back (as if it were running late). This covers the start of the game and
  teleporting.
- **Running late.** Held trains run late. The departure boards show the expected time; there is already a
  "delayed" state.

### 3. Riding: sat inside, with other passengers

- **Inside the carriage** (`buildTrainCar`): a floor, inside lining, end walls with a door through, seats in
  bays of 2+2 facing each other with a central aisle, luggage racks, and ceiling lights that are lit from
  dusk.
  - The window band becomes glass you can see through. The native renderer already draws blended surfaces
    after solid ones.
  - The seats, moquette and panels are modelled in the general style of a regional diesel unit, not copied from
    any livery or drawing.
- **Seated passengers.**
  - Each car carries 3–14 passengers in seats, picked from the train's service number (so the same train
    always has the same people).
  - They use `buildHumanFigure` with a new seated pose: thighs forward, knees bent 90°, feet on the floor,
    hands on the lap.
  - They're built only for cars within 150 m of the player, from a reused pool, for the frame time.
- **The player.**
  - Boarding puts the player in a free seat in the car they boarded, in the same seated pose, visible.
  - Every frame the figure is fixed to the seat through the car's position and heading.
  - Movement keys do nothing while riding. The camera keys still look around.
- **Camera while riding.** A close third-person view from inside the car, kept inside the car's shell by the
  camera rule below (the car is a box it can't leave).
- **Getting off.** Getting off is unchanged: you stand on the platform beside your door.
- **Native.** The port (`src/shared/port.ts`) does the same, from the same functions.

### 4. A camera that stops at what's in the way (every mode, web and native)

A new pure function in `src/camera/clearView.ts`:

`clearView(pivot, wanted, probe) -> reach (0..1)` casts the line from the pivot (the player's head, the car's
roof, the plane's centre) to where the camera wants to be. It stops 0.3 m short of the first thing in the way,
as Minecraft's third-person camera does.

`probe` tests, along that line:
- building, castle, shelter, wall, hedge and fence footprints, with their bottoms and tops (`Spans`). So a
  camera looking over a low wall is fine, and an arch is seen through underneath. The line is cut against
  each footprint's edges, from the obstacle index (`eachNear`).
- the ground, sampled along the line, so a ridge between you and the camera counts;
- vehicles, as boxes: cars and coaches, train cars, aircraft;
- indoors, the room's walls and ceiling, as a ray against the footprint instead of today's clamp.
- while riding, the inside of the carriage.

- **Easing.** The camera snaps in at once and eases back out (as the web's on-foot camera does now).
- **Modes.** It runs for walking (outside and in), swimming, driving, cycling, piloting, riding and boating.
  The trip drop and the earthquake shake are applied before the rule, not after, so they can't push the
  camera back into a wall.
- **Not obstacles.** Trees and lamp posts don't stop the camera: they're thin, and Minecraft's leaves don't
  either.
- **Shared code.** The web (`controls.ts`, the pilot camera in `main.ts`) and the port (`port.ts`) call the
  same function.

### 5. Water you can't drive on, and that looks like water

- **No driving on water, anywhere it's drawn.**
  - Wet means drawn as water. For a lake, that is inside the outline and not in a hole; the bank rule is
    measured against the drawn sheet, and the reservoir's ground is checked against its level to settle it.
  - Every new, stolen or summoned car starts its last dry spot where it is (web and port).
  - Natively the sea is drawn at the level the game uses.
- **Swimming.** On foot you swim in all of it, the reservoir included, as now.
- **Look**, on both renderers with the same numbers:
  - small waves (moving normals from layered sine and noise);
  - the sky reflected more at grazing angles (Fresnel);
  - a sun glint;
  - deeper water darker and shallow water lighter, from the ground height under it.

  On the web this is a water material (patched through `onBeforeCompile`, like the ground's looks). Natively it
  is a "water" look in the C++ shader, with a time uniform. The sea and lakes both use it.

### 6. Boats

**A new mode, `boat`.**
- It is built like the pilot mode: its own state and step, `stepBoat` in `src/boats/boat.ts`, shared by the
  web and the port.
- A boat floats on the water surface, bobbing with the same waves the shader draws.
- It is pushed by its engine, oars or sail, turned by its rudder, and slowed by drag.
- It can't go where it isn't wet: it grounds at the shore and stops.

**Getting on and off.** E boards a boat within reach. E again leaves it:
- you step ashore if you're beside dry land;
- otherwise you go into the water swimming.

**The kinds:**

| Kind | Where | Moves by | Top speed |
|---|---|---|---|
| Rowing boat | the reservoir | oars (the player rows, a rowing pose) | about 2 m/s |
| Dinghy | Harlech beach, pulled up on the sand, slid into the sea | small outboard | about 4 m/s |
| Motor boat | Porthmadog harbour | inboard, with a wake | about 9 m/s |
| Yacht | Porthmadog harbour | sail, driven by the wind's direction and strength; slow under motor with the sail down | — |
| Jet ski | Porthmadog harbour and Harlech beach | — | quick, sharp turning |

The game has no wind, so a steady wind is added. It comes from the south-west, its strength varies through
the day, and it is shown by the yacht's sail and its pennant.

**Where they're moored.** Moorings are listed in a small data file (`public/world/boats.json`): positions
chosen on drawn water near the real slipways and moorings (Porthmadog harbour, the reservoir's bank, Harlech
beach), checked against the water data by a test.

**Models.** Procedural, like the train:
- hulls from lofted sections, with decks, seats and gunwales;
- outboard and inboard engines, oars in rowlocks;
- a mast, boom and sail, and rigging;
- the jet ski's body and handlebars.

**Saving.** Saving while in a boat saves the boat and where it is.

**Native.** Boats are added to the port's movers group, so they're drawn natively with no C++ change.

## Order of work

Each part is its own change, checked fully before the next:

1. Two tracks and signalling (1, 2).
2. Riding inside, with passengers (3).
3. The camera (4).
4. Water: no driving on it, and the look (5).
5. Boats (6).

## Checks (each part)

- **Tests:**
  - the loops are parsed and keep their junctions;
  - a train takes its own loop road and switches without a jump;
  - a platform clears the road it serves;
  - same-direction trains keep 600 m;
  - two opposing trains in sight never share single track: a long simulated day, checked every step;
  - a held train is out of sight;
  - the player's seat follows the car, and the figure is visible and seated;
  - movement does nothing while riding;
  - `clearView` stops short of a wall, sees over a low wall, sees under an arch, stops at a ridge and at a car,
    and stays inside the carriage;
  - a car can't get onto the sea, the reservoir or a lake, whether new, stolen or summoned;
  - each boat floats, is stopped by the shore, boards and leaves (ashore and into the water), and saves;
  - each mooring is on water;
  - the pipeline's loop test changes to keep the loop.
- **The full suite**, `tsc`, the build, and the native build and bake.
- **The fixed regression shots, web and native, against `main`:**
  - the station from two places, now showing both loop roads;
  - the track at (63, −299);
  - Penyrhwylfa;
  - the reservoir;
  - the castle;
  - the street at night.

  Plus each part's own shots:
  - Porthmadog's loop;
  - inside a carriage with passengers;
  - the camera against a wall;
  - the sea and the reservoir;
  - each boat.

## Left to the builder

- Exact seat pitch, colours, lights' strength, wave scales, boat speeds and handling.
- How the switches are drawn.
- The pool sizes, within the frame budget.

## Not in this change (found, not done)

- The bus and coach riding has the same "respawn under the vehicle" pattern as the train. It's listed, not
  fixed: the owner asked about trains.
- The Harlech footbridge slabs and the black tree at Penyrhwylfa are on `main` already (seen natively
  2026-12-15).
