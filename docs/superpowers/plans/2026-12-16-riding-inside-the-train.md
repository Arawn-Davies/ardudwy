# Riding Inside the Train Implementation Plan

> **Status, 2026-12-25:** Done (#32), 2026-12-21. Its boxes were never ticked as the work went in.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Riding a train puts you in a seat inside a carriage you can see out of, with other passengers seated around you, on the web and natively.

**Architecture:**
- **Layout:** a pure layout module (`src/world/carriage.ts`) owns the seat plan, which passengers sit where, the car-to-world transform, and the clamp that keeps a camera inside the car.
- **Interior:** `buildTrainCar` gains the interior and real glazing.
- **Passengers:** a pooled module (`src/world/passengers.ts`) seats passengers in cars near you.
- **The player:** the controls gain a seated, carried state. The web (`main.ts`) and the port (`port.ts`) wire the same functions.

**Tech Stack:** TypeScript, Three.js, Vitest. Native: QuickJS running `src/shared/port.ts`, which draws the movers group with no C++ change.

**Spec:** `docs/superpowers/specs/2026-12-15-trains-camera-water-boats-design.md`, §3 (Riding: sat inside, with other passengers).

## Global Constraints

- **Interior:**
  - A floor, inside lining, end walls with a door through, seats in bays of 2+2 facing each other with a central aisle, luggage racks, and ceiling lights lit from dusk.
  - The window band is glass you can see through.
  - The look is the general style of a regional diesel unit, not copied from any livery or drawing.
- **Passengers:**
  - 3–14 per car, in seats, picked from the train's service number (the same train always has the same people).
  - `buildHumanFigure` with a seated pose: thighs forward, knees bent 90°, feet on the floor, hands on the lap.
  - Built only for cars within 150 m of the player, from a reused pool.
- **Player:**
  - Boarding puts you in a free seat in the car you boarded, in the same seated pose, visible.
  - You stay fixed to the seat through the car's position and heading every frame.
  - Movement keys do nothing; the camera keys still look around.
- **Camera while riding:** a close third-person view from inside the car, kept inside the car's shell. Part 4 later replaces the clamp with `clearView`.
- **Getting off:** unchanged: you stand on the platform beside your door.
- **Native:** `src/shared/port.ts` does the same, from the same functions.
- **Project rules:**
  - Web is the golden source.
  - Every change is checked with web and native shots against `main`: station from two places, track (63,−299), Penyrhwylfa, reservoir, castle, street at night, plus this part's own shot of the inside of a carriage with passengers.
  - Docs-only commits get `[skip ci]`, but never the branch head.
  - No Claude attribution.

## Review Focus

1. **A full back car:** a car can't be so full that you have no seat. `passengerSeats` always leaves the player's seat (`PLAYER_SEAT`) free. Pinned in Task 1.
2. **Getting off, skipping a ride (G) or being thrown off at the end of the line:** your figure stands again and moves normally (not stuck seated, not carried). Fixed by Task 5 Step 3's getting-off list and checked in its Step 4 and Task 7's shots: there's no DOM harness for `controls`.
3. **Looking straight up or down while riding:** the camera stays between the floor and the ceiling, not through the roof or under the train. Pinned in Task 1 (`keepInCarriage` clamps y).
4. **Dusk while riding:** the ceiling lights come on as the street lamps do, and go off at dawn. Pinned in Task 3.
5. **Through a passing loop and round curves:** the seat follows the car's own road and heading, with no jump at the switch. Pinned in Task 1 (`seatInWorld` from `pose`) and checked in Task 7's shots at Harlech's loop.

---

### Task 1: The carriage layout

**Files:**
- Create: `src/world/carriage.ts`
- Test: `src/world/carriage.test.ts`

**Interfaces:**
- Consumes: `CAR_LENGTH` from `src/world/trainService.ts`. A car pose is `{ x: number; y: number; z: number; heading: number }`, as `trainService.pose(k, car)` returns it.
- Produces:
  - `FLOOR = 1.0`, the car's floor height above rail, as `buildTrainCar` has it. `SEAT_HEIGHT = FLOOR + 0.45`. `INNER_HALF_WIDTH = 1.3`. `CEILING = 3.4`.
  - `type Seat = { x: number; z: number; facing: 1 | -1 }`: car-local, metres. +z runs to the car's back; `facing` is the local z the sitter looks along.
  - `seatsIn(front: boolean): Seat[]`.
  - `PLAYER_SEAT = 0`: an index into the back car's seats, never given to a passenger.
  - `passengerSeats(service: string, car: number, seatCount: number, keepFree?: number): number[]`.
  - `seatInWorld(pose, seat: Seat): { x: number; y: number; z: number; heading: number }`.
  - `keepInCarriage(pose, point: { x: number; y: number; z: number }, margin = 0.25): { x: number; y: number; z: number }`.

- [ ] **Step 1: Write the failing tests**

```ts
test("seats come in bays of 2+2 facing each other, with an aisle down the middle", () => {
  const seats = seatsIn(false);
  expect(seats.length).toBeGreaterThanOrEqual(32);
  for (const s of seats) expect(Math.abs(s.x)).toBeGreaterThan(0.35); // (the aisle clear)
  expect(new Set(seats.map((s) => s.facing))).toEqual(new Set([1, -1]));
  for (const s of seats) expect(Math.abs(Math.abs(s.z) - (CAR_LENGTH - 0.6) / 4)).toBeGreaterThan(0.9); // (the doorways clear)
  expect(seatsIn(true).length).toBeLessThan(seats.length); // (the cab takes the front car's nose)
});

test("each car carries 3 to 14 passengers, the same people every time for a service, never in the player's seat", () => {
  const n = seatsIn(false).length;
  for (const svc of ["1A01", "2B17", "1J99"]) for (const car of [0, 1]) {
    const a = passengerSeats(svc, car, n, PLAYER_SEAT);
    expect(a.length).toBeGreaterThanOrEqual(3);
    expect(a.length).toBeLessThanOrEqual(14);
    expect(new Set(a).size).toBe(a.length);
    expect(a).not.toContain(PLAYER_SEAT);
    expect(passengerSeats(svc, car, n, PLAYER_SEAT)).toEqual(a);
  }
  expect(passengerSeats("1A01", 0, n)).not.toEqual(passengerSeats("2B17", 0, n));
});

test("a seat is carried with the car: turned with its heading, at seat height", () => {
  const seat = { x: 1, z: 2, facing: 1 as const };
  const p = seatInWorld({ x: 100, y: 5, z: 200, heading: Math.PI / 2 }, seat);
  expect(p.y).toBeCloseTo(5 + SEAT_HEIGHT);
  expect(Math.hypot(p.x - 100, p.z - 200)).toBeCloseTo(Math.hypot(1, 2));
  const q = seatInWorld({ x: 100, y: 5, z: 200, heading: 0 }, seat);
  expect(p.heading - q.heading).toBeCloseTo(Math.PI / 2);
});

test("a camera is kept inside the carriage: not through the side, the end, the roof or the floor", () => {
  const pose = { x: 0, y: 0, z: 0, heading: 0.7 };
  const far = keepInCarriage(pose, { x: 40, y: 20, z: -40 });
  const local = /* far in car-local: rotate (far - pose) by -heading */ toLocal(pose, far);
  expect(Math.abs(local.x)).toBeLessThanOrEqual(INNER_HALF_WIDTH - 0.25 + 1e-6);
  expect(Math.abs(local.z)).toBeLessThanOrEqual((CAR_LENGTH - 0.6) / 2 - 0.25 + 1e-6);
  expect(far.y).toBeLessThanOrEqual(pose.y + CEILING - 0.25 + 1e-6);
  expect(keepInCarriage(pose, { x: 0, y: -10, z: 0 }).y).toBeGreaterThanOrEqual(pose.y + FLOOR + 0.25 - 1e-6);
  const inside = { x: 0.2, y: 2, z: 1 };
  expect(keepInCarriage(pose, inside)).toEqual(inside); // (inside already: untouched)
});
```

`toLocal` is a three-line helper in the test file (rotate by −heading about y).

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/world/carriage.test.ts`
Expected: FAIL, because `./carriage` doesn't exist.

- [ ] **Step 3: Implement `src/world/carriage.ts`**

- **Seats:**
  - Seats sit at `x = ±0.55` (aisle) and `±1.0` (window), in facing pairs `1.9 m` apart.
  - They fill the car's length except a `1.0 m` vestibule round each doorway (`z = ±(CAR_LENGTH − 0.6)/4`) and `1.2 m` at each end.
  - The front car also loses its first `2.4 m` (the cab, at −z).
- **Passengers:**
  - The count is 3 + (hash % 12), drawn from a string hash of `service + ":" + car`.
  - The seats come from a seeded shuffle (mulberry32 on that hash) of every seat index except `keepFree`.
- **Transforms:**
  - `seatInWorld` and `keepInCarriage` use the same transform as the car's mesh: `group.position = pose`, `group.rotation.y = pose.heading`.
  - `keepInCarriage` clamps in car-local coordinates, then transforms back.

- [ ] **Step 4: Run them and see them pass**

Run: `npx vitest run src/world/carriage.test.ts`
Expected: 4 passed.

- [ ] **Step 5: Commit**

`git add src/world/carriage.ts src/world/carriage.test.ts && git commit -m "Carriage layout: seats in 2+2 bays, the same passengers per service, seats and cameras carried with the car"`

### Task 2: The seated pose

**Files:**
- Modify: `src/npc/human.ts` (the object `buildHumanFigure` returns, beside `sit()`)
- Test: `src/npc/human.test.ts`

**Interfaces:**
- Produces: `seat(): void` on `buildHumanFigure`'s result, a seated passenger pose. `stand()`, which `animate`, `ride` and `sit` already call, undoes it. Also `SEATED_DROP`: metres from the seat height down to the figure's origin.

- [ ] **Step 1: Write the failing test**

```ts
test("seated: thighs forward, knees bent 90°, feet down, hands on the lap; walking again stands it up", () => {
  const f = buildHumanFigure(7);
  f.seat();
  const leg = f.group.getObjectByName("leftLeg")!.parent!;
  expect(leg.rotation.x).toBeCloseTo(Math.PI / 2, 1);                 // thigh forward
  expect(f.group.getObjectByName("leftShin")!.parent!.rotation.x).toBeCloseTo(-Math.PI / 2, 1); // shin hangs down
  const arm = f.group.getObjectByName("rightArm")!.parent!;
  expect(arm.rotation.x).toBeGreaterThan(0.3);                         // forearms toward the lap, not out to a wheel
  expect(arm.rotation.x).toBeLessThan(0.9);
  f.animate(0);
  expect(leg.rotation.x).toBeCloseTo(0, 1);
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npx vitest run src/npc/human.test.ts -t seated`
Expected: FAIL, because `f.seat is not a function`.

- [ ] **Step 3: Implement `seat()`**

Like `sit()`, but each knee is set to `-Math.PI / 2` and the arms to `0.6` rad. The group's y is the caller's: the seat height minus the thigh's pivot height × `FIGURE_SCALE`. Export `SEATED_DROP`, that drop in metres, so callers can place a figure.

- [ ] **Step 4: Run it and see it pass**

Run: `npx vitest run src/npc/human.test.ts`
Expected: all pass.

- [ ] **Step 5: Commit**

`git commit -am "A seated pose: thighs forward, knees bent, hands on the lap"`

### Task 3: The interior and real glazing

**Files:**
- Modify: `src/world/trainService.ts` (`buildTrainCar`, and the after-dark lighting in `step`)
- Test: `src/world/trainService.test.ts`

**Interfaces:**
- Consumes: `seatsIn(front)`, `FLOOR`, `INNER_HALF_WIDTH` and `CEILING` from Task 1.
- Produces, as named children of each car group:
  - `"interior"`: a group holding the floor, lining, end walls with doorways, `"seats"` (one merged mesh), `"racks"` (one merged mesh) and `"ceilingLights"` (one mesh, its own material).
  - `"trainWindows"`, which stays named so for the existing after-dark code, becomes the see-through band.

- [ ] **Step 1: Write the failing tests**

```ts
test("a carriage is hollow: from a seat you see out through the window band, not into the body", () => {
  const car = buildTrainCar(false);
  car.updateMatrixWorld(true);
  const seat = seatsIn(false)[0];
  const from = new THREE.Vector3(seat.x, SEAT_HEIGHT + 0.7, seat.z);
  const ray = new THREE.Raycaster(from, new THREE.Vector3(Math.sign(seat.x), 0.1, 0).normalize());
  const hit = ray.intersectObject(car, true)[0];
  expect(hit.object.name).toBe("trainWindows");
  const m = (hit.object as THREE.Mesh).material as THREE.MeshStandardMaterial;
  expect(m.transparent).toBe(true);
  expect(m.opacity).toBeLessThan(0.6);
});

test("inside: seats, racks and ceiling lights, one mesh each, and the lights come on with the street lamps", () => {
  const s = createTrainService(rail, () => 0, () => {}); // (the file's existing test railway)
  const car = buildTrainCar(false);
  for (const n of ["seats", "racks", "ceilingLights"]) expect(car.getObjectByName(n)).toBeInstanceOf(THREE.Mesh);
  // through the service: dark at noon, lit after dark, dark again by day
  s.trains.push({ t: { along: 500, dir: 1, speed: 0, waiting: 0, waited: 0 }, cars: [car, buildTrainCar(false)], order: 0 });
  const lit = () => ((car.getObjectByName("ceilingLights") as THREE.Mesh).material as THREE.MeshStandardMaterial).emissive.getHex() !== 0;
  s.step(0.1, false, () => true);
  expect(lit()).toBe(false);
  s.step(0.1, true, () => true);
  expect(lit()).toBe(true);
  s.step(0.1, false, () => true);
  expect(lit()).toBe(false);
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/world/trainService.test.ts -t "hollow|inside:"`
Expected: FAIL. The first ray hits the solid body; `seats` is undefined.

- [ ] **Step 3: Implement**

- **Body:**
  - Rebuild it as two extrusions of the section: below the band (`FLOOR`→`2.1`) and above it (`2.9`→roof).
  - Pillars `0.12 m` wide every `1.9 m` (the bay pitch).
  - The body material is `side: THREE.DoubleSide`, so it's solid from inside too.
- **Glass:** `"trainWindows"` is a `2.9`→`2.1` band of `opacity 0.35, transparent, depthWrite false`. Keep its emissive after-dark behaviour.
- **Interior:**
  - A cream lining (`0xe8e2d0`) on the sides and ceiling.
  - A blue-grey floor (`0x3c4652`).
  - End walls with a `0.9 m` doorway.
  - Seats in moquette blue (`0x2e4a7a`): base `0.45 m` high, back `0.65 m`. Each seat is a box pair placed at its `Seat` and merged with `mergeGeometries`.
  - Racks: a `0.3 m` shelf over each window row at `2.95 m`.
  - `"ceilingLights"`: a strip down the centre at `CEILING − 0.02`, emissive `0xfff2d0` when lit.
- **Lighting:** `step`'s after-dark code sets the ceiling lights' emissive alongside the windows'.

- [ ] **Step 4: Run the file's tests and see them pass**

Run: `npx vitest run src/world/trainService.test.ts src/world/carriage.test.ts`
Expected: all pass.

- [ ] **Step 5: Commit**

`git commit -am "Carriages inside: seats in bays, racks, lights from dusk, and windows you see out of"`

### Task 4: Seated passengers near you

**Files:**
- Create: `src/world/passengers.ts`
- Test: `src/world/passengers.test.ts`

**Interfaces:**
- Consumes: `seatsIn`, `passengerSeats`, `seatInWorld` and `PLAYER_SEAT` from Task 1; `seat()` and `SEATED_DROP` from Task 2; `trainService.trains` and `trainService.pose(k, car)`.
- Produces:
  - `PASSENGER_RANGE = 150`.
  - `createPassengers(parent: THREE.Object3D, poolSize = 32): { update(trains: { cars: unknown[]; service?: string; done?: boolean }[], pose: (k: number, car: number) => { x: number; y: number; z: number; heading: number }, viewer: { x: number; z: number }): void; shown(): number }`.
  - Each figure is a `buildHumanFigure(seed)` from the pool, seated with `seat()`. Its seed is a hash of service, car and seat, so a person looks the same every time.

- [ ] **Step 1: Write the failing tests**

```ts
test("passengers sit only in cars within 150 m, never more than the pool, the same people for a service", () => {
  const parent = new THREE.Group();
  const p = createPassengers(parent, 32);
  const trains = [{ cars: [0, 0], service: "1A01" }, { cars: [0, 0], service: "2B17" }];
  const at = [{ x: 0, z: 0 }, { x: 1000, z: 0 }]; // (the second train far off)
  const pose = (k: number, car: number) => ({ x: at[k].x, y: 0, z: at[k].z + car * CAR_LENGTH, heading: 0 });
  p.update(trains, pose, { x: 0, z: 0 });
  const near = passengerSeats("1A01", 0, seatsIn(true).length).length + passengerSeats("1A01", 1, seatsIn(false).length, PLAYER_SEAT).length;
  expect(p.shown()).toBe(Math.min(near, 32));
  const placed = parent.children.filter((c) => c.visible).map((c) => `${c.position.x.toFixed(2)},${c.position.z.toFixed(2)}`).sort();
  p.update(trains, pose, { x: 0, z: 0 });
  expect(parent.children.filter((c) => c.visible).map((c) => `${c.position.x.toFixed(2)},${c.position.z.toFixed(2)}`).sort()).toEqual(placed);
  for (const c of parent.children) if (c.visible) expect(Math.hypot(c.position.x, c.position.z)).toBeLessThan(150 + CAR_LENGTH);
});

test("a train moved away takes its passengers out of sight with it", () => {
  const parent = new THREE.Group();
  const p = createPassengers(parent, 32);
  const trains = [{ cars: [0, 0], service: "1A01" }];
  let x = 0;
  const pose = (_k: number, car: number) => ({ x, y: 0, z: car * CAR_LENGTH, heading: 0 });
  p.update(trains, pose, { x: 0, z: 0 });
  x = 5000;
  p.update(trains, pose, { x: 0, z: 0 });
  expect(p.shown()).toBe(0);
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/world/passengers.test.ts`
Expected: FAIL, because `./passengers` doesn't exist.

- [ ] **Step 3: Implement `createPassengers`**

- Each update:
  - Collect the `(train, car)` pairs whose pose is within `PASSENGER_RANGE` of the viewer, nearest first, skipping `done` trains.
  - For each, take its passenger seats. The back car (car 1) keeps `PLAYER_SEAT` free.
  - Hand out pooled figures until the pool runs out, and hide the rest.
- Placing a figure: `position = seatInWorld(...)` minus `SEATED_DROP` in y, `rotation.y = heading`.
- A figure is rebuilt (its colours) only when the seed it serves changes.

- [ ] **Step 4: Run them and see them pass**

Run: `npx vitest run src/world/passengers.test.ts`
Expected: 2 passed.

- [ ] **Step 5: Commit**

`git add src/world/passengers.* && git commit -m "Passengers seated in the cars near you, the same people for a service, from a pool"`

### Task 5: You, seated: carried by the train, looking round inside it (web)

`controls.ts` has no test harness (it needs the DOM), and the port's walker isn't `controls`. So the riding camera goes in a pure function that both the web and the port call, and that is what gets tested. The wiring is checked by Task 7's shots.

**Files:**
- Modify: `src/world/carriage.ts` and `src/world/carriage.test.ts` (the riding camera)
- Modify: `src/player/controls.ts` (a seated state)
- Modify: `src/main.ts`: boarding (~line 736), the per-frame riding code (~3031–3045), getting off (~1259–1275, ~2171), and the figure's visibility

**Interfaces:**
- Consumes: Task 1's `seatsIn`, `PLAYER_SEAT`, `seatInWorld` and `keepInCarriage`; Task 2's `seat()` and `SEATED_DROP`; Task 4's `createPassengers`; `followCamera` and `INDOOR_DISTANCE` from `src/player/walker.ts`.
- Produces:
  - In `carriage.ts`: `ridingCamera(pose, at: { x: number; y: number; z: number }, yaw: number, pitch: number): { x: number; y: number; z: number }`. It returns `keepInCarriage(pose, followCamera(at, yaw, pitch, INDOOR_DISTANCE, 0))`.
  - On `controls`: `seatAt(at: { x: number; y: number; z: number; heading: number } | undefined, camera?: (at, yaw, pitch) => { x: number; y: number; z: number }): void`.
    - Given a seat, the walker is put there each frame: no gravity, no push-out, and movement, jump and run are ignored. The look keys still turn the view, and the camera comes from `camera`.
    - `undefined` frees you, standing, in walk mode.

- [ ] **Step 1: Write the failing test** (`carriage.test.ts`)

```ts
test("riding, the camera stays inside the car whichever way you look, and looks the way you turn", () => {
  const pose = { x: 50, y: 4, z: -30, heading: 1.2 };
  const at = seatInWorld(pose, seatsIn(false)[PLAYER_SEAT]);
  for (let yaw = 0; yaw < 2 * Math.PI; yaw += 0.4) for (const pitch of [-1.4, -0.5, 0, 0.5, 1.4]) {
    const c = ridingCamera(pose, at, yaw, pitch);
    const l = toLocal(pose, c);
    expect(Math.abs(l.x)).toBeLessThan(INNER_HALF_WIDTH);
    expect(Math.abs(l.z)).toBeLessThan((CAR_LENGTH - 0.6) / 2);
    expect(c.y).toBeGreaterThan(pose.y + FLOOR);
    expect(c.y).toBeLessThan(pose.y + CEILING);
  }
  expect(Math.hypot(ridingCamera(pose, at, 0, 0).x - at.x, ridingCamera(pose, at, 0, 0).z - at.z)).toBeGreaterThan(0.3); // (behind you, not in your head)
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npx vitest run src/world/carriage.test.ts -t riding`
Expected: FAIL, because `ridingCamera` is not exported.

- [ ] **Step 3: Implement `ridingCamera`, then `seatAt`, then wire `main.ts`**

- **Boarding:**
  - `riding = { train: k, from }`.
  - The figure stays visible, posed with `figure.seat()`.
  - Remove `figure.visible = false`.
- **Each frame while riding:**
  - `const pose = trainPose(k, 1)` and `const at = seatInWorld(pose, seatsIn(false)[PLAYER_SEAT])`.
  - `controls.seatAt({ ...at, y: at.y - SEATED_DROP }, (a, yaw, pitch) => ridingCamera(pose, a, yaw, pitch))`.
  - The figure goes to `at`, facing `at.heading`.
  - This replaces `controls.respawn(p.x, p.z, true)`.
- **Getting off** (arriving, skipping with G, the end of the line): `controls.seatAt(undefined)` before the existing respawn on the platform; the figure animates standing again.
- **Passengers:** `createPassengers(scene, 32)` once, then `.update(trainService.trains, trainPose, controls.player())` each frame beside `trainService.step`.

- [ ] **Step 4: Run the suite, tsc, then look**

Run: `npx vitest run && npx tsc --noEmit`
Expected: all pass, tsc clean.

Then on the dev server, board at Harlech and check you're seated and carried, W and Space do nothing, the mouse looks round, the camera stays inside, and you stand on the platform at the next stop.

- [ ] **Step 5: Commit**

`git commit -am "Riding: sat in your seat, carried by the train, looking round inside it, among passengers (web)"`

### Task 6: The same natively

**Files:**
- Modify: `src/shared/port.ts`: boarding (~1198–1210), the per-frame riding code (~1477–1482), the camera (~1700–1712), the figure's visibility (~1754), getting off (~2397–2410 and ~1100–1106), and the passengers in `movers`

**Interfaces:**
- Consumes: Tasks 1, 2 and 4, and Task 5's `ridingCamera`. The port has its own walker and camera code, not `controls.ts`.

- [ ] **Step 1: Implement**

- **Placing you:** the walker goes to `seatInWorld(trainService.pose(riding.train, 1), seatsIn(false)[PLAYER_SEAT])`, less `SEATED_DROP`. Pad movement is already zeroed while riding.
- **Your figure:**
  - `figure.group.visible` is also true while riding, posed with `figure.seat()` and facing the seat's heading.
  - Getting off returns it to the walk pose.
- **Camera while riding:** `ridingCamera(pose, walker.pos, yaw, pitch)`, in place of the follow camera.
- **Passengers:** `createPassengers(movers, 32)`, updated each frame beside `trainService.step`.

- [ ] **Step 2: Run the suite, tsc, the build and the native build**

Run: `npx vitest run && npx tsc --noEmit && npm run build`, then the project's full native build (capture, bake, `ports/desktop/native.sh`, rsync the world, codesign).
Expected: all pass; the native build exits 0.

- [ ] **Step 3: Commit**

`git commit -am "Riding natively: seated in the carriage among passengers, the camera inside it"`

### Task 7: Verification

**Files:** none changed (shots go to the scratchpad and the share).

- [ ] **Step 1: The fixed regression shots, web and native, against `main`**

The station from two places, the track at (63,−299), Penyrhwylfa, the reservoir, the castle, the street at night (22:30).
Expected: no change apart from the trains' new look.

- [ ] **Step 2: This part's own shots, web and native**

- Board at Harlech. Shoot from your seat looking forward, looking out of the window, and at noon and 22:30 (the ceiling lights on).
- Ride through Harlech's loop.

Expected: the seats, passengers and lit lights are seen; outside is seen through the glass; the camera never shows the outside of the body from within.

- [ ] **Step 3: Native relaunch and share**

Quit the old copy and open one. Put the comparison sheets in `/Volumes/Archive/harlech/checks/` with `cp -X`, then delete `._*` and `.DS_Store`. The share keeps only the latest sheets.

- [ ] **Step 4: Ledger**

`Task 7: complete (...)` with the suite count and the shot list.
