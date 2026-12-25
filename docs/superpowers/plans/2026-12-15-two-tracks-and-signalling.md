# Two Tracks and Signalling Implementation Plan

> **Status, 2026-12-25:** Done (#30), 2026-12-21. Its boxes were never ticked as the work went in.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Harlech and Porthmadog passing loops (and Porthmadog's CE siding) from OpenStreetMap, and
make sure no two trains are ever seen meeting outside a loop. Trains stay about hourly.

**Architecture:**
- **Pipeline.** The pipeline keeps the second road of each loop, and the siding, in `railway.json`.
- **Railway model.** `Railway` gains `loops` (each a road with its own polyline, between two junctions on the
  main line) and `sidings`. A train's `along` stays on the main line; `roadAt` puts it on the road it uses,
  keeping left as on the real line.
- **Signalling.** A new pure module, `signalling.ts`, works out each step how far each train may run. It
  keeps 600 m behind the train ahead, waits in a loop for an oncoming train, and holds an oncoming train that's
  out of sight. `stepTrain` stops short of that limit. `trainService` (shared by the web and the native port)
  applies it, given where the viewer is.

**Tech Stack:** TypeScript, three.js, vitest; Python pipeline (pytest in the GDAL container); QuickJS port
(`src/shared/port.ts`), C++ renderer unchanged.

**Spec:** `docs/superpowers/specs/2026-12-15-trains-camera-water-boats-design.md` (Part 1: §1 and §2)

## Global Constraints

- **Loops.** Two loops inside the map:
  - Harlech: OSM 240116811 "Down Loop" / 240116812 "Up Loop", ≈363 m.
  - Porthmadog: OSM 521007812 "Down Loop" / 173464660 "Up Loop", ≈385 m.
  - Track centres ≈3.4 m apart.
  - The CE siding is OSM 173464658, 380 m: track only, and no train uses it.
- **Directions.** `along` increases from Porthmadog towards Talybont. Down trains (towards Pwllheli) are
  `dir === -1` and use the Down Loop; up trains are `dir === 1` and use the Up Loop.
- **Gaps and sight.**
  - Same-direction trains never close within `FOLLOW_GAP = 600` m (centre to centre), on any section, seen
    or not.
  - In sight means within `SIGHT = 2000` m of the viewer, measured as the stretch of line within 2 km of
    them. When riding, the viewer is the train ridden.
- **Holding.**
  - Held trains out of sight stop at once, where they are.
  - A train in a loop waits for the oncoming train to clear the section ahead, at its far junction, short by
    `LOOP_MARGIN = 30` m.
- **Frequency.** Trains stay about hourly; the timetable is not thinned.
- **Same code everywhere.** The web game and the native port run the same functions. No C++ changes.
- **Repo rules:**
  - Never run prettier on this repo.
  - Commit locally only; never push without the owner's go-ahead in that turn.
  - No Claude attribution in commits.
  - Docs-only commits end with `[skip ci]`.
- **Every task:**
  - `npx vitest run` (the whole suite) passes, as does `npx tsc --noEmit`.
  - Pipeline changes: `docker compose run --rm pipeline pytest pipeline/tests -q`.

## Review Focus

1. **The viewer moving fast along the line** (driving beside it, riding a train): the train held out of sight
   may come into sight standing on open line, and if the one in sight is heading at it, it is moved back out
   of sight. Check it is never seen passing through another train. Owned by Task 4's day-long simulation:
   the viewer is moved along the line at 30 m/s.
2. **A teleport into the middle of two oncoming trains on single track.** The next step must leave no conflict
  in sight. The later service is moved back out of sight, or retired if the line's end is nearer. Task 4,
  `resolve after a jump`.
3. **Deadlock.** Two trains each waiting for the other, at opposite ends of a section or of a loop. Every
   train must keep moving: a long run where no train waits more than 20 real minutes. Task 4.
4. **A station inside a loop** (Harlech's is). A train stopped at the platform, then waiting in the loop,
   still shows the right departure state on the boards, and a rider gets off on the right side. Task 3
   (station stop on a loop road) and Task 6's shots.
5. **The trim at the map's ends.** Porthmadog's loop sits near the trimmed end of the line: it must be kept
   whole, not cut. Task 2, `trimRailway keeps a loop whole`.

---

## File Structure

| File | Responsibility |
|---|---|
| `pipeline/ardudwy_pipeline/railway.py` (modify) | Keep each loop's second road and `service=siding` ways, with `railway:track_ref`; write `loops` and `sidings` to `railway.json` |
| `pipeline/tests/test_railway.py` (modify) | Loop kept with its ref; siding kept apart from the line |
| `pipeline/data/osm-railway.json`, `public/world/railway.json` (regenerated) | Snapshot with track refs and sidings; built railway with loops |
| `src/world/railway.ts` (modify) | `Loop`, `Track` types; `parseRailway` reads loops and sidings; `roadAt`; `stationSpot`; platforms clear the road they serve; `trimRailway` keeps loops whole; `stepTrain(…, limit?)` |
| `src/world/signalling.ts` (create) | `sightWindow`, `limits`, `resolve`: the rules of §2 |
| `src/world/trackMesh.ts` (create) | Ballast, rail and sleeper geometry for any road (moved out of `main.ts`) |
| `src/world/trainService.ts` (modify) | Cars posed on their road; `step(dt, lampsOn, keep, viewer)` applies the limits; `dispatch(…, viewer)` places no train in conflict in sight |
| `src/world/busService.ts` (modify) | `boardSpots` uses `stationSpot` |
| `src/main.ts`, `src/shared/port.ts`, `ports/core/js/bake.ts` (modify) | Wiring: the viewer passed in; the track built for every road; the shelters on `stationSpot`; the bake writes the trimmed loops |

---

### Task 1: The pipeline keeps the loops and the siding

**Files:**
- Modify: `pipeline/ardudwy_pipeline/railway.py:24-127`
- Test: `pipeline/tests/test_railway.py`
- Regenerate: `pipeline/data/osm-railway.json` (`refresh-railway`), `public/world/railway.json` (`railway`)

**Interfaces:**
- Produces: `railway.json` gains:
  - `"loops": [{"points": [x0, z0, …], "ref": "Up Loop" | "Down Loop" | ""}]`: each the road the chain didn't
    take, from one junction to the other, in world metres;
  - `"sidings": [[x0, z0, …]]`.

  `line` is unchanged in meaning: the through route.
- Snapshot: each `rails[]` entry may carry `"ref"` (from `railway:track_ref`). A new `sidings: [{id, points}]`
  holds `railway=rail` + `service=siding` ways.

- [ ] **Step 1: Change the loop test to keep the loop, and add a siding test**

```python
def test_a_passing_loop_doesnt_end_the_line_and_is_kept():
    a, b, c, d = [0.0, 0.0], [100.0, 0.0], [200.0, 0.0], [300.0, 0.0]
    line, loops = chain_with_loops([[d, c], [c, [150.0, 5.0], b], [c, [150.0, -5.0], b], [b, a]])
    assert line[0] == d and line[-1] == a
    assert len(loops) == 1 and loops[0][0] in (b, c) and loops[0][-1] in (b, c)
    assert [150.0, 5.0] in line or [150.0, 5.0] in loops[0]
    assert [150.0, -5.0] in line or [150.0, -5.0] in loops[0]

def test_loops_keep_their_track_ref_and_sidings_stay_off_the_line():
    raw = {"elements": [
        {"type": "way", "id": 1, "tags": {"railway": "rail"}, "geometry": [{"lat": 0, "lon": 0}, {"lat": 0, "lon": 1}]},
        {"type": "way", "id": 2, "tags": {"railway": "rail", "railway:track_ref": "Up Loop"}, "geometry": [{"lat": 0, "lon": 1}, {"lat": 0.0001, "lon": 1.5}, {"lat": 0, "lon": 2}]},
        {"type": "way", "id": 3, "tags": {"railway": "rail", "railway:track_ref": "Down Loop"}, "geometry": [{"lat": 0, "lon": 1}, {"lat": -0.0001, "lon": 1.5}, {"lat": 0, "lon": 2}]},
        {"type": "way", "id": 4, "tags": {"railway": "rail"}, "geometry": [{"lat": 0, "lon": 2}, {"lat": 0, "lon": 3}]},
        {"type": "way", "id": 5, "tags": {"railway": "rail", "service": "siding"}, "geometry": [{"lat": 0, "lon": 2.5}, {"lat": 0.001, "lon": 3}]},
    ]}
    out = build_railway(normalise_railway(raw, to_bng, "x"), CFG)
    assert len(out["loops"]) == 1 and out["loops"][0]["ref"] in ("Up Loop", "Down Loop")
    assert len(out["sidings"]) == 1
    assert len(out["line"]) // 2 >= 4  # (the through route, not the siding)
```

- [ ] **Step 2: Run the tests and watch them fail**

Run: `docker compose run --rm pipeline pytest pipeline/tests/test_railway.py -q`
Expected: FAIL. `chain_with_loops` is not defined; there is no `loops` key.

- [ ] **Step 3: Implement**

- `normalise_railway`:
  - keeps `ref` (from `railway:track_ref`) on rails;
  - puts `railway=rail` ways with `service=siding` into `sidings` (other `service` values are still
    dropped).
- `chain_with_loops(pieces) -> tuple[list, list[list]]`: `chain`'s join, returning the pieces it set aside
  (both ends already on the line) as loops. `chain` stays, returning only the line, for its other callers.
- `build_railway`:
  - writes `loops`, each the set-aside piece in world metres plus that rail's `ref`;
  - writes `sidings`.

  The set-aside piece is matched back to its rail by its points.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `docker compose run --rm pipeline pytest pipeline/tests -q`
Expected: all pass.

- [ ] **Step 5: Regenerate the data and check it**

Run: `docker compose run --rm pipeline python -m ardudwy_pipeline refresh-railway && docker compose run --rm pipeline python -m ardudwy_pipeline railway`, then `git diff --stat pipeline/data/osm-railway.json public/world/railway.json`.

Expected: 2 loops (refs set) and 1 siding in `railway.json`.

The refresh brings today's OSM. If anything changed beyond the refs and the siding (stations, platforms, line
points), keep only those additions: write them into the old snapshot by hand, and ledger the ruling.

- [ ] **Step 6: Commit**

```bash
git add pipeline/ardudwy_pipeline/railway.py pipeline/tests/test_railway.py pipeline/data/osm-railway.json public/world/railway.json
git commit -m "Railway: keep the Harlech and Porthmadog passing loops and the CE siding"
```

### Task 2: The railway model knows the loops

**Files:**
- Modify: `src/world/railway.ts`
- Test: `src/world/railway.test.ts`

**Interfaces:**
- Consumes: Task 1's `loops` / `sidings` JSON.
- Produces:
  - `export type Track = { points: number[]; at: number[]; length: number }`. `Railway` is a `Track`, and
    `trackAt(r: Track, along)` takes a `Track`.
  - `export type Loop = Track & { from: number; to: number; ref: string; left: 1 | -1 }`:
    - `from < to` are the main line's `along` at its two junctions;
    - the loop's points run in the direction of increasing `along`;
    - `left` is `1` when the loop road is on the left of a `dir === 1` train.
  - `Railway` gains `loops: Loop[]` and `sidings: Track[]`.
  - `export function roadOf(r: Railway, along: number, dir: 1 | -1): number`: `-1` for the main road, else
    the index into `loops`. Trains keep left: a `dir` train takes the loop road where
    `loop.left === dir`, else the main road.
  - `export function roadAt(r: Railway, along: number, road: number): { x: number; z: number; heading: number }`:
    `trackAt` on the main line for `road === -1`. Otherwise it is the loop's own point at
    `(along - from) / (to - from) * loop.length`.
  - `export function stationSpot(r: Railway, st: Station): { x: number; z: number; heading: number; side: 1 | -1 }`:
    - takes the platform whose centre line is nearest the station's node, and the point on it nearest the node;
    - `side` is the sign of the platform's offset from the road it serves (away from the track);
    - `heading` is the main line's there.
  - `parseRailway` clears each platform from the road it serves: the main line or a loop, whichever its
    centre line is nearer.
  - `trimRailway(r, keep, beyond)` widens its range to keep any loop it touches whole, and keeps the
    sidings that touch the range.

- [ ] **Step 1: Write the failing tests** (in `railway.test.ts`)

```ts
// a straight line north-south with a loop 3.4 m to its east between along 100 and 300
const straight = { line: [0, 0, 0, -400], stations: [{ name: "A", x: -5, z: -200 }],
  loops: [{ points: [0, -100, 3.4, -120, 3.4, -280, 0, -300], ref: "Down Loop" }], sidings: [[0, -350, 10, -390]] };

test("a loop is read with its junctions along the line, its length and its ref", () => {
  const r = parseRailway(straight);
  expect(r.loops).toHaveLength(1);
  expect(r.loops[0].from).toBeCloseTo(100, 0);
  expect(r.loops[0].to).toBeCloseTo(300, 0);
  expect(r.loops[0].ref).toBe("Down Loop");
  expect(r.sidings).toHaveLength(1);
});
test("trains keep left: each direction takes its own road through a loop", () => {
  const r = parseRailway(straight);
  expect(roadOf(r, 200, r.loops[0].left)).toBe(0); // the loop road, for the direction it's on the left of
  expect(roadOf(r, 200, r.loops[0].left === 1 ? -1 : 1)).toBe(-1); // the main road, for the other
  expect([roadOf(r, 50, 1), roadOf(r, 50, -1)]).toEqual([-1, -1]);
});
test("a train switches onto a loop road and back without a jump", () => {
  const r = parseRailway(straight);
  const road = (a: number) => (a > 100 && a < 300 ? 0 : -1); // (on the loop road between the junctions)
  for (const a of [99, 100, 101, 299, 300, 301]) {
    const p = roadAt(r, a, road(a)), q = roadAt(r, a + 0.5, road(a + 0.5));
    expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThan(1);
  }
  expect(roadAt(r, 200, 0).x).toBeCloseTo(3.4, 1);
});
test("a platform beside the loop road is cleared from that road, not from the main line", () => {
  const r = parseRailway({ ...straight, platforms: [[5.5, -150, 5.5, -250]] });
  const px = r.platforms[0][0];
  expect(px - 3.4).toBeGreaterThanOrEqual(1.45 + 1.2 - 0.01);
});
test("stationSpot stands on the station's platform, its side away from the track", () => {
  const r = parseRailway({ ...straight, platforms: [[-4, -150, -4, -250]] });
  const s = stationSpot(r, r.stations[0]);
  expect(s.x).toBeLessThan(-2);
  expect(s.side).toBe(-1);
});
test("trimRailway keeps a loop whole", () => {
  const r = parseRailway(straight);
  const t = trimRailway(r, (_x, z) => z < -150, 50); // (would cut at along 150, inside the loop)
  expect(t.loops).toHaveLength(1);
  expect(t.loops[0].length).toBeCloseTo(r.loops[0].length, 0);
});
test("the real railway: Harlech's and Porthmadog's loops, about 3.4 m apart, down trains on the Down Loop", async () => {
  const r = parseRailway(JSON.parse(readFileSync("public/world/railway.json", "utf8")));
  expect(r.loops).toHaveLength(2);
  for (const l of r.loops) {
    expect(l.length).toBeGreaterThan(330);
    expect(l.length).toBeLessThan(420);
    const mid = roadAt(r, (l.from + l.to) / 2, r.loops.indexOf(l)), main = trackAt(r, (l.from + l.to) / 2);
    expect(Math.hypot(mid.x - main.x, mid.z - main.z)).toBeGreaterThan(2.5);
    expect(Math.hypot(mid.x - main.x, mid.z - main.z)).toBeLessThan(5);
    // the loop road is used by dir === left; down trains (dir -1) use the Down Loop
    expect(l.ref === "Down Loop" ? l.left : -l.left).toBe(-1);
  }
});
```

Which side is left: for a forward direction `(fx, fz)` (x east, z south), left is `(fz, −fx)`. On the
straight test line, `dir === 1` runs from z 0 towards z −400 (north), so the loop at +x (east) is on its right
and `left === -1`.

The data test settles the real line. If it fails on the ref check, the left-hand rule is wrong for this line:
choose roads by `ref` instead (Down Loop for `dir === -1`), and ledger the ruling.

- [ ] **Step 2: Run them and watch them fail**

Run: `npx vitest run src/world/railway.test.ts`
Expected: FAIL. `roadOf`, `roadAt` and `stationSpot` aren't exported; `loops` is undefined.

- [ ] **Step 3: Implement** the Interfaces above in `src/world/railway.ts`.

- `from` / `to` are `nearestAlong` of the loop's two end points; reverse the points if the first is the far
  junction.
- `left` is the sign of (loop's mid point − main line's point at the same along) · `(fz, −fx)`, where
  `(fx, fz)` is the main line's forward direction there.
- Platforms: run `clearOfTrack` against the polyline of whichever road their centre line is nearest.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npx vitest run src/world/railway.test.ts && npx tsc --noEmit`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/world/railway.ts src/world/railway.test.ts
git commit -m "Railway model: passing loops (trains keep left), sidings, platforms clear the road they serve"
```

### Task 3: Trains stop short of a limit, and ride their own road

**Files:**
- Modify: `src/world/railway.ts` (`stepTrain`), `src/world/trainService.ts` (`pose`)
- Test: `src/world/railway.test.ts`, `src/world/trainService.test.ts`

**Interfaces:**
- Consumes: Task 2's `roadOf`, `roadAt`.
- Produces:
  - `stepTrain(t: Train, r: Railway, dt: number, limit?: number)`. `limit` is the `along` the train's
    centre must not pass, in its direction of travel.
    - The train brakes to stand at `limit` (as it does for a station) when that comes before the next stop.
    - It stands with no `at` and no `waiting`, and moves on once the limit has moved.
    - With no `limit`, it behaves as today.
  - `pose(k, car)` uses `roadAt(rail, along, roadOf(rail, along, t.dir))`.

- [ ] **Step 1: Write the failing tests**

```ts
test("a train brakes to a stand at its limit and goes on when it moves", () => {
  const r = parseRailway({ line: [0, 0, 0, -5000], stations: [{ name: "A", x: 0, z: 0 }, { name: "B", x: 0, z: -5000 }] });
  const t = newTrain(10, 1);
  for (let i = 0; i < 600; i++) stepTrain(t, r, 0.1, 1000);
  for (let i = 0; i < 3000; i++) stepTrain(t, r, 0.1, 1000);
  expect(t.along).toBeLessThanOrEqual(1000);
  expect(t.along).toBeGreaterThan(990);
  expect(t.speed).toBe(0);
  expect(t.at).toBeUndefined();
  for (let i = 0; i < 600; i++) stepTrain(t, r, 0.1, 4000);
  expect(t.along).toBeGreaterThan(1050);
});
test("a train in a loop is drawn on its own road, 3.4 m from the other direction's", () => {
  // createTrainService on the loop railway of Task 2; one train each way placed mid-loop
  // expect the two front cars' poses to be 3.4 ± 0.3 m apart
});
test("a train stopping at a station inside a loop stops on its loop road, beside the platform", () => {
  // a station at along 200 inside the loop; a dir with loop.left === dir stops there; its pose is on the loop road
});
```

Fill in the second and third tests with `createTrainService(r, () => 0, () => {})`. Put trains straight into
`service.trains` the way the existing tests in `trainService.test.ts` do, and read `service.pose(k, 0)`.

- [ ] **Step 2: Run them and watch them fail**

Run: `npx vitest run src/world/railway.test.ts src/world/trainService.test.ts`
Expected: FAIL. The limit is ignored; the poses lie on the main line.

- [ ] **Step 3: Implement** `limit` in `stepTrain`: `stopAt` is the nearer, in `dir`, of the next stop and
`limit`. If it stops for the limit, set `speed = 0` and don't set `at` or `waiting`. Update `pose`.

- [ ] **Step 4: Run them and watch them pass**

Run: `npx vitest run src/world && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/world/railway.ts src/world/trainService.ts src/world/railway.test.ts src/world/trainService.test.ts
git commit -m "Trains stand at a signal's limit, and run on their own road through a loop"
```

### Task 4: Signalling: never seen meeting outside a loop

**Files:**
- Create: `src/world/signalling.ts`
- Test: `src/world/signalling.test.ts`

**Interfaces:**
- Consumes: `Railway` (with `loops`), `Train`, `CAR_LENGTH` (23), `nearestAlong`, `trackAt`.
- Produces:
  - `export const FOLLOW_GAP = 600; export const SIGHT = 2000; export const LOOP_MARGIN = 30;`
  - `export function sightWindow(r: Railway, viewer: { x: number; z: number } | undefined): [number, number] | undefined`:
    - the `along` range of the line within `SIGHT` of the viewer: `v ± sqrt(SIGHT² − d²)` around
      `v = nearestAlong(viewer)`, where `d` is the viewer's distance from the line;
    - `undefined` when there's no viewer or `d > SIGHT`.
  - `export type Running = { t: Train; order: number }`. `order` is the service's departure in game minutes,
    for "the later service waits".
  - `export function limits(r: Railway, trains: Running[], window: [number, number] | undefined): (number | undefined)[]`,
    for each train the `along` it may run to, or `undefined` for no limit. The rules:
    1. **Follow.** The nearest same-direction train ahead: no nearer than `FOLLOW_GAP` behind it. This
       applies always.
    2. **Wait in a loop.** A train in, or approaching, loop L, whose next single-line section (beyond L, up
       to the next loop or the line's end) holds an oncoming train not yet wholly inside L, and where the
       stretch between the two overlaps `window`: it may run only to L's far junction less `LOOP_MARGIN`.
    3. **Hold.** An oncoming pair with no loop between them, the stretch between them overlapping `window`:
       one is held at its current `along`, with its speed set to 0 by the caller.
       - The held one is the one outside `window`; if both are outside, the larger `order`.
       - If both are inside, it's left to `resolve`.
  - `export function resolve(r: Railway, trains: Running[], window: [number, number] | undefined): number[]`,
    the indices it moved. For each oncoming pair, with no loop between them, both inside `window`:
    - the larger `order` is moved back, along its own direction, to just outside `window` (100 m past its
      edge) and stood still;
    - if that is past the line's end, its index is returned for retiring.

- [ ] **Step 1: Write the failing tests**

```ts
// helpers: a straight 20 km line with one loop at 9800..10200; trains as Running[]
test("a train keeps 600 m behind the one ahead going the same way, seen or not", () => {
  // two dir 1 trains at 1000 and 1300 → the follower's limit ≤ 1300 - 600
});
test("two oncoming trains meet in the loop: the first there waits at its far junction", () => {
  // dir 1 at 9900 (in the loop), dir -1 at 12000, window covering both
  // → the dir 1 train's limit = 10200 - 30; the dir -1 train has no limit from it
});
test("a train already in the loop's other road doesn't hold one waiting at the far end", () => {
  // both inside the loop → neither limited by the other
});
test("out of sight, oncoming trains on single track are not held", () => {
  // both at 3000 and 4000, window [15000, 19000] → no limits
});
test("the train out of sight is held, not the one in sight", () => {
  // dir 1 at 3000 in window [1000, 5000], dir -1 at 6000 → the dir -1 train is held at 6000
});
test("both out of sight with the stretch between in sight: the later service waits", () => {
  // dir 1 at 900, dir -1 at 5100, window [1000, 5000], orders 60 and 30 → the dir 1 train held
});
test("resolve after a jump: both in sight on single track, the later is moved back out of sight", () => {
  // dir 1 at 3000 (order 90), dir -1 at 4000 (order 30), window [2000, 6000] → dir 1 moved to ≤ 1900
});
test("a whole day on the real line: never seen meeting outside a loop, nobody stuck", () => {
  // the real public/world/railway.json, trimmed as main.ts does (or untrimmed), createTrainService with the
  // viewer: (a) at Harlech station, (b) at Llanbedr, (c) moving along the line at 30 m/s and back, (d) riding
  // the first train dispatched. Dispatch and step from 06:00 to 22:00 at dt = 0.25 s (the game clock: 2 real
  // seconds a game minute).
  // Every step: for each oncoming pair both within the window and no loop between them, expect the gap
  // between them to stay > 2 * CAR_LENGTH. For each train, track the longest time standing outside a station:
  // expect < 20 real minutes. Expect at least 12 services each way to have run.
});
```

Write the helpers once at the top of the file. The day-long test is the guard: if it's slow (> 20 s), use
dt = 0.5.

- [ ] **Step 2: Run them and watch them fail**

Run: `npx vitest run src/world/signalling.test.ts`
Expected: FAIL. The module doesn't exist.

- [ ] **Step 3: Implement** `sightWindow`, `limits` and `resolve` as specified.

- Sections are worked out from `r.loops` sorted by `from`.
- A train is "wholly inside L" when its centre is within `[L.from + CAR_LENGTH, L.to − CAR_LENGTH]`.
- "The stretch between them overlaps the window" means `[min(a, b), max(a, b)]` intersects `window`.

- [ ] **Step 4: Run them and watch them pass**

Run: `npx vitest run src/world/signalling.test.ts`
Expected: the unit tests pass. The day-long test needs Task 5's wiring; until then it fails on the missing
`viewer` parameter. Leave it failing, and say so in the ledger.

- [ ] **Step 5: Commit**

```bash
git add src/world/signalling.ts src/world/signalling.test.ts
git commit -m "Signalling: follow 600 m behind, wait in a loop, hold the oncoming train out of sight"
```

### Task 5: The train service applies the signals, given where you are

**Files:**
- Modify: `src/world/trainService.ts` (`dispatch`, `step`), `src/world/busService.ts` (`boardSpots`)
- Test: `src/world/trainService.test.ts`, `src/world/signalling.test.ts` (the day-long test now passes), `src/world/busService.test.ts`

**Interfaces:**
- Consumes: Task 4's `sightWindow`, `limits`, `resolve`; Task 3's `stepTrain(…, limit)`.
- Produces:
  - `dispatch(day: number, minutes: number, viewer?: { x: number; z: number })`:
    - a new train placed in conflict in sight (per `limits` rule 3, or `resolve`) is placed further back
      along its run until it isn't;
    - if that is before its start, the service is skipped (it is "not yet left").
  - `step(dt: number, lampsOn: boolean, keep?: (k: number) => boolean, viewer?: { x: number; z: number })`:
    each step it calls `resolve` (retiring what it returns, unless `keep`), then `limits`, then `stepTrain`
    with each train's limit. A held train has its `speed` set to 0.
  - `RunningTrain` gains `order: number`, the service's departure in minutes.
  - `boardSpots(rail)` places each board at `stationSpot`, 1 m in from the platform's back edge, facing the
    track.

- [ ] **Step 1: Write the failing tests**

```ts
test("dispatch doesn't put a train where it would meet an oncoming one in sight", () => {
  // real railway; dispatch at 14:00 with the viewer at Harlech; for every oncoming pair in the window with no
  // loop between, expect none
});
test("a departure board stands on its platform, not on the track", () => {
  // real railway: every boardSpots(r) point is ≥ 2.5 m from every road (main, loops)
});
```

- [ ] **Step 2: Run them and watch them fail**

Run: `npx vitest run src/world/trainService.test.ts src/world/busService.test.ts src/world/signalling.test.ts`
Expected: FAIL. At Harlech the board lies within 2.5 m of the loop road; dispatch makes conflicts; the
day-long test fails.

- [ ] **Step 3: Implement** the Interfaces above.

- [ ] **Step 4: Run them and watch them pass**

Run: `npx vitest run && npx tsc --noEmit`
Expected: the whole suite passes.

- [ ] **Step 5: Commit**

```bash
git add src/world/trainService.ts src/world/busService.ts src/world/*.test.ts
git commit -m "Train service: signals applied each step from where you are; boards on their platforms"
```

### Task 6: Track for every road, the station furniture, web and native wiring

**Files:**
- Create: `src/world/trackMesh.ts`
- Modify: `src/main.ts:1150-1299` (track, shelters, `step`/`dispatch` calls at ~3070), `src/shared/port.ts` (~2345, ~2365: `dispatch`/`step` with the viewer), `ports/core/js/bake.ts:229-240` (writes the trimmed `loops` and `sidings`)
- Test: `src/world/trackMesh.test.ts`

**Interfaces:**
- Consumes: `Track`, `trackAt`, `roadAt`, `stationSpot`.
- Produces:
  - `export function trackGeometry(roads: Track[], ground: (x: number, z: number) => number): { ballast: Float32Array; rails: Float32Array; sleepers: { x: number; y: number; z: number; heading: number }[] }`.
  - The same strips as `main.ts` builds today: ballast 3.2 m wide at +0.12, rails at ±0.72 and +0.32,
    sleepers every 0.7 m at +0.2, a 3 m step, all built per road.
  - `main.ts` passes `[r, ...r.loops, ...r.sidings]`.
  - `world.setRailLine` is called with each road. If it takes one line, give it a `setRailLines(lines: number[][])`
    alongside, and ledger the ruling.
  - Shelters and nameboards are placed from `stationSpot`. The shelter goes 1.2 m in from the platform's back
    edge, the nameboard along the platform's edge.
  - The viewer:
    - web: `riding ? trainService.pose(riding.train, 0) : controls's player position`;
    - port: `riding ? trainService.pose(riding.train, 0) : walker or car position`.

- [ ] **Step 1: Write the failing test**

```ts
test("the track is laid along every road: a loop road gets its own rails 3.4 m from the main line's", () => {
  const r = parseRailway(/* Task 2's straight railway */);
  const g = trackGeometry([r, ...r.loops], () => 0);
  const sleepersInLoop = g.sleepers.filter((s) => s.z < -150 && s.z > -250);
  expect(new Set(sleepersInLoop.map((s) => Math.round(s.x))).size).toBe(2); // two lines of sleepers
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/world/trackMesh.test.ts`
Expected: FAIL. The module doesn't exist.

- [ ] **Step 3: Implement** `trackGeometry`, then replace `main.ts`'s inline track build with it. Wire the
viewer into the web and port calls; make the bake write the trimmed `loops`/`sidings`; move the shelters onto
`stationSpot`.

- [ ] **Step 4: Run the whole suite, the types and the build**

Run: `npx vitest run && npx tsc --noEmit && npm run build`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/world/trackMesh.ts src/world/trackMesh.test.ts src/main.ts src/shared/port.ts ports/core/js/bake.ts
git commit -m "Track for every road (loops and the siding), shelters on their platforms, signals wired in web and native"
```

### Task 7: Verify on the web and natively, against main

**Files:** none (shots in the session scratchpad).

- [ ] **Step 1: Web shots, branch against `main`** (Vite from the tree and from the `main` worktree, as before)
  - the station from 2 positions: both loop roads with rails and sleepers, the platforms clear of both, boards
    and shelters on the platforms;
  - the track at (63, −299);
  - Penyrhwylfa aerial;
  - the reservoir;
  - the castle;
  - night lamps;
  - new: Porthmadog's loop from above, and from the platform.

  Expected: unchanged except the second road, the siding and the moved furniture.
- [ ] **Step 2: Watch two trains cross at Harlech**
  - On the web, put the viewer at Harlech station.
  - Advance the clock (the debug handle) until two opposing services are due there.
  - Take shots every 10 s: one train waits in the loop, the other comes in on the other road, and they pass.
- [ ] **Step 3: Native**
  - Quit the user's copy.
  - Build, capture and bake (`SP/native-build.sh`).
  - `diff -rq` the baked world against `main`'s: only the railway meshes and `railway-built.json` should
    differ.
  - Take native shots of the same list with `--shot`, hidden.
  - Relaunch one copy for the owner.
- [ ] **Step 4: Ledger the results and stop**
  - Report the shots, as full paths.
  - Report what differs, and anything held back.
  - No push and no PR without the owner's go-ahead.
