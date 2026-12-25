# Better models, real interiors, terraces as houses, and handling

> **Status, 2026-12-25:** Built (#26). Interiors have since been fitted out by what a building is (`src/world/fitout.ts`).

## Why

The owner played the native and web games after desktop phase 2 (#25) and asked for:
- **Models:** much better buildings, castle, planes and jets, cars, buses, coaches and trains; motorbikes.
- **Terraced houses:** shown as separate houses, not one long block.
- **Interiors:** fixed, checked with screenshots at the doors from outside, on the threshold, and inside.
- **Cycling:** an animation with the rider's feet on the pedals.
- **Fly mode:** the free camera moves only while a key is held. Space goes up, Shift down, and C speeds you up.
- **Cheats and handling:** a cheat for indestructible vehicles; nitrous (hold Shift in any vehicle).
- **Water:** real water, which no vehicle drives on, with a swimming animation for people.
- **Verification:** every change checked for regressions across all checks, with screenshots, reviewed and fixed until clean.

## What the door sheet found (2026-12-15, seven doors, both games)

Taken at three terraced houses, a detached house, a semi, the Lion Hotel and a shop in Harlech: outside facing
the door, inside after E, and inside facing back out. Every fault below shows in both games, so each one is in
the shared code.

1. **Rooms without their walls or ceiling.** In the shop and in terraced houses 0 and 2, the room is roofless.
   Its walls stop short or are missing, and from inside you see the town and the castle.
2. **A grey slab at every front door.** A pale untextured block stands in front of the lower door, outside.
3. **The wrong name inside.** The Lion Hotel's interior calls itself Yr Hebog, another pub's name.
4. **Rooms seen from outside.** Outside the Lion Hotel, the room's walls show through the building's own walls.
5. **A controller hint on the keyboard.** Inside, the message says "Y at the door to leave" (natively): on a
   keyboard it's E.
6. **Terraces drawn as one building.** 424 long, thin residential buildings are each a whole row. They have one
   door and one unbroken roof, with their windows evenly spaced along the front.

## Phases

Each phase is its own PR, merged before the next starts.

1. **The door sheet as a tool, then interiors and doors.**
   - `ports/desktop/doorsheet.sh` takes the three shots at the sample doors in both games and lays them out
     side by side.
   - Fixes for findings 1 to 5: rooms that fill the building with walls and a ceiling, the door's opening
     drawn properly, the right name, and keyed messages.
2. **Terraces as houses.**
   - A building mapped as a row (its proportions, its kind, the houses either side) is split into houses.
   - Each house gets its own door and windows, with chimneys at the party walls and roofs that step with
     the slope. Each also gets its own interior.
   - The split is the same in both games and in the bake.
3. **The castle and stone in shape.**
   - Towers drawn as true drums, 10.4 m across per Clark, and the gatehouse's twin towers and stair turrets.
   - Walls as straight runs with flat faces, crenellated parapets and string courses.
   - The survey and plan still decide what's solid; only the drawing changes.
   - Stone photos scaled to Harlech's 0.2 to 0.5 m stones.
4. **Vehicles.**
   - Better car, bus, coach and train models.
   - Motorbikes: placed about the towns like the bicycles, ridden like a car with a bike's handling, leaning
     in the turns.
   - Cycling: the rider's feet on the pedals, the cranks turning with speed, and hands on the bars.
5. **Aircraft.** Better models for the light aircraft, the twin-jet and the wide-body: their fuselage, wings,
   engines, gear and liveries.
6. **Handling.**
   - **Fly mode:** the camera moves only while keys are held and stops on release. Space goes up, Shift down,
     C speeds you up.
   - **Nitrous:** hold Shift in a car, on a bike or motorbike, or in a plane or jet, for a burst of power.
   - **Indestructible vehicles:** a God Mode switch, covering planes too.
   - **Water:** no vehicle drives onto the sea, a lake or the reservoir (or out over them). People swim with
     an animation, slowly.

## How every change is checked (the gates)

A phase is done only when all of these pass, with their outputs looked at:
- `npm test`, including the baked castle sweep, with every test passing. Each fix comes with a test that
  failed first.
- The Mac, Linux and Switch builds.
- The contact sheet (web against native at the reference views) and the door sheet, taken before and after
  and compared.
- Screenshots, web and native, of everything the phase changed.
- A fresh reviewer reads the phase's diff. Its findings are fixed, and the review runs again, until it comes
  back clean.

## Left to the builder

- How the models are built: geometry made in code, as now, at a cost both renderers and the Switch can carry.
- How a terrace is split: by its length, its mapped entrances, and the houses' widths round Harlech, about
  4.5 to 6 m.
