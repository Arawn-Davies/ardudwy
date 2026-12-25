# A Camera That Stops at What's in the Way: Implementation Plan

> **Status, 2026-12-25:** Done, 2026-12-21. The camera has since been taught to follow you (`src/camera/followView.ts`) and to slide along walls (`clearView.ts`).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** In every mode, on the web and natively, the third-person camera stops 0.3 m short of the first thing between you and where it wants to be. That covers buildings, walls and fences (with their heights), the ground, vehicles, a room's walls and ceiling, and the carriage you're riding in. It snaps in at once and eases back out.

**Architecture:** `src/camera/clearView.ts` is one pure function, `clearView(pivot, wanted, probe) → reach (0..1)`, plus `easeReach`. Each caller builds a `Probe` from what it has (the obstacle index and spans, the ground, nearby vehicle boxes, the room, the carriage) and scales its camera line by the reach.

**Spec:** `docs/superpowers/specs/2026-12-15-trains-camera-water-boats-design.md` §4.

## Global Constraints
- Stop 0.3 m (`CLEAR_GAP`) short of the first hit.
- Footprints are cut by their edges, from the obstacle index (`eachNear`), with their `Spans`. A footprint with no span is solid all the way up.
- Small footprints (0.7 m or less across: trunks, lamp posts) are not obstacles.
- Easing: in at once; out at `EASE_OUT` = 2.4 of the full reach a second, as the on-foot camera today.
- Modes: walking (outside and in), swimming, driving, cycling, piloting, riding (train, bus), and later boating.
- The trip drop and the earthquake shake are applied before the rule, not after.
- The web (`controls.ts`, the pilot camera in `main.ts`) and the port (`port.ts`) call the same function.

## Review Focus
1. Standing with your back to a wall: the camera is in front of the wall, not through it, and doesn't flicker.
2. Low walls and fences: you see over them, and the camera doesn't snap in when the line passes above.
3. A car with buildings both sides (a narrow street): the chase camera comes in, then out again without popping.
4. Indoors, upstairs: the camera stays under the ceiling and inside the walls.
5. Planes on the ground among hangars: the chase camera stops at the hangar wall.

---

### Task 1: `clearView` and `easeReach`

**Files:** Create `src/camera/clearView.ts`, `src/camera/clearView.test.ts`.

**Produces:**
- `CLEAR_GAP = 0.3`, `EASE_OUT = 2.4`.
- `type Box = { x: number; y: number; z: number; heading: number; halfW: number; halfL: number; height: number }`: y is the box's base, `heading` as a mesh's rotation.y, `halfW` across (x), `halfL` along (z).
- `type Probe = { solids?: { index: ObstacleIndex; spans: Spans }; ground?: (x, z) => number; boxes?: Box[]; room?: { points: number[]; ceiling: number }; inside?: Box }`.
- `clearView(pivot: V3, wanted: V3, probe: Probe): number`.
- `easeReach(now: number, target: number, dt: number): number`.

**Tests**, one each:
- stops short of a wall;
- sees over a low wall;
- sees under an arch (its span's bottom above the line);
- stops at a ridge in the ground;
- stops at a car;
- stays inside a room (its walls and its ceiling);
- stays inside the carriage (`inside`);
- ignores a tree trunk;
- clear line gives 1;
- easing snaps in and eases out.

### Task 2: The web cameras
**Files:** Modify `src/player/controls.ts` (walk, indoors, swim, bus ride, drive, cycle), `src/main.ts` (pilot, the riding camera through `ridingCamera`, the probe: solids, spans, ground, vehicle boxes near you).
- `controls` gets `setCameraProbe(p: () => Probe)`.
- The walk camera's building-only search is replaced by `clearView`. The drive camera uses it too.
- `main.ts` builds the boxes from traffic, coaches, trains and planes within 60 m of you.

### Task 3: The port's cameras
**Files:** Modify `src/shared/port.ts` (the same modes, the same probe).

### Task 4: Checks
- The suite, tsc, the build and the native build.
- Web and native shots: against a wall, in a narrow street driving, indoors, and a plane by a hangar. Plus the fixed regression list.
