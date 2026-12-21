import { expect, test } from "vitest";
import { newTrain, parseRailway, type Train } from "./railway";
import { FOLLOW_GAP, LOOP_MARGIN, type Running, SIGHT_EDGE, crowdsSight, limits, resolve, sightWindow } from "./signalling";

// a straight line 20 km long, north to south (along = z), with one passing loop at 9800..10200
const line = parseRailway({
  line: [0, 0, 0, 20000],
  stations: [],
  platforms: [], platformWidths: [],
  crossings: [],
  loops: [{ points: [0, 9800, 3.4, 9820, 3.4, 10180, 0, 10200], ref: "Up Loop" }],
  sidings: [],
});
const train = (along: number, dir: 1 | -1, order = 0): Running => {
  const t: Train = newTrain(along, dir);
  t.speed = 20;
  return { t, order };
};

test("the sight window is the stretch of line within 2 km of the viewer, none for a viewer far off", () => {
  expect(sightWindow(line, { x: 0, z: 5000 })).toEqual([3000, 7000]);
  const w = sightWindow(line, { x: 1200, z: 5000 })!;
  expect(w[0]).toBeCloseTo(5000 - 1600, 0);
  expect(w[1]).toBeCloseTo(5000 + 1600, 0);
  expect(sightWindow(line, { x: 2500, z: 5000 })).toBeUndefined();
  expect(sightWindow(line, undefined)).toBeUndefined();
});

test("a train keeps 600 m behind the one ahead going the same way, seen or not", () => {
  const ls = limits(line, [train(1000, 1), train(1300, 1)], undefined);
  expect(ls[0]).toBeLessThanOrEqual(1300 - FOLLOW_GAP);
  expect(ls[1]).toBeUndefined();
  const down = limits(line, [train(5000, -1), train(4700, -1)], undefined);
  expect(down[0]).toBeGreaterThanOrEqual(4700 + FOLLOW_GAP);
});

test("two oncoming trains meet in the loop: the first there waits at its far junction", () => {
  const ls = limits(line, [train(9900, 1), train(12000, -1)], [8000, 14000]);
  expect(ls[0]).toBe(10200 - LOOP_MARGIN);
  expect(ls[1]).toBeUndefined();
  // the same the other way: the down train in the loop waits at its far (lower) junction
  const back = limits(line, [train(10100, -1), train(8000, 1)], [7000, 12000]);
  expect(back[0]).toBe(9800 + LOOP_MARGIN);
});

test("a train approaching the loop is held at its far junction too, not let out onto the single line", () => {
  const ls = limits(line, [train(9500, 1), train(11000, -1)], [8000, 14000]);
  expect(ls[0]).toBe(10200 - LOOP_MARGIN);
});

test("a train already in the loop's other road doesn't hold one waiting at the far end", () => {
  const ls = limits(line, [train(10050, 1), train(10000, -1)], [8000, 14000]);
  expect(ls[0]).toBeUndefined();
  expect(ls[1]).toBeUndefined();
});

test("out of sight, oncoming trains on single track are not held", () => {
  const ls = limits(line, [train(3000, 1), train(4000, -1)], [15000, 19000]);
  expect(ls).toEqual([undefined, undefined]);
});

test("the train out of sight is held, not the one in sight", () => {
  const ls = limits(line, [train(3000, 1), train(6000, -1)], [1000, 5000]);
  expect(ls[0]).toBeUndefined();
  expect(ls[1]).toBe(6000);
});

test("both out of sight with the stretch between in sight: the later service waits", () => {
  const ls = limits(line, [train(900, 1, 60), train(5100, -1, 30)], [1000, 5000]);
  expect(ls[0]).toBe(900);
  expect(ls[1]).toBeUndefined();
});

test("trains that have passed each other, running apart, hold nobody", () => {
  const ls = limits(line, [train(5000, 1), train(4000, -1)], [1000, 8000]);
  expect(ls).toEqual([undefined, undefined]);
});

test("resolve after a jump: both in sight on single track, the later is moved back out of sight", () => {
  const ts = [train(3000, 1, 90), train(4000, -1, 30)];
  const gone = resolve(line, ts, [2000, 6000]);
  expect(gone).toEqual([]);
  expect(ts[0].t.along).toBeLessThanOrEqual(1900);
  expect(ts[0].t.speed).toBe(0);
  expect(ts[1].t.along).toBe(4000);
});

test("resolve: moved back past the line's end, it's returned for retiring", () => {
  const ts = [train(300, 1, 90), train(1500, -1, 30)];
  expect(resolve(line, ts, [0, 3000])).toEqual([0]);
});

test("one train each way in sight: a second going the same way is stood at the edge of sight", () => {
  const ls = limits(line, [train(9000, 1), train(6000, 1), train(15000, -1)], [8000, 12000]);
  expect(ls[1]).toBeLessThanOrEqual(8000 - SIGHT_EDGE);
  // the down train is the only one its way in sight-to-be: not stood at the edge for that
  expect(ls[2] === undefined || ls[2] <= 12000).toBe(true);
  // already at the edge: held where it is
  const at = limits(line, [train(9000, 1), train(7990, 1)], [8000, 12000]);
  expect(at[1]).toBe(7990);
});

test("crowding sight: a train placed in sight with another its way already there", () => {
  const others = [train(9000, 1).t];
  expect(crowdsSight(train(10000, 1).t, others, [8000, 12000])).toBe(true);
  expect(crowdsSight(train(10000, -1).t, others, [8000, 12000])).toBe(false);
  expect(crowdsSight(train(7000, 1).t, others, [8000, 12000])).toBe(false);
});

test("in a loop, a train waits only for an oncoming train in sight; one out of sight comes on to meet it there", () => {
  const ls = limits(line, [train(9900, 1), train(15000, -1)], [8000, 12000]);
  expect(ls[0]).toBeUndefined(); // (the down train at 15 km is out of sight: nothing to wait for yet)
  expect(ls[1]).toBeUndefined(); // (and the loop's between them: it comes on)
  // once it's in sight, the up train waits in the loop
  expect(limits(line, [train(9900, 1), train(11500, -1)], [8000, 12000])[0]).toBe(10200 - LOOP_MARGIN);
});

test("a loop the up train has gone past its waiting point in is no loop between them: the oncoming one is held", () => {
  const ls = limits(line, [train(10185, 1), train(13000, -1)], [8000, 12000]);
  expect(ls[1]).toBe(13000);
});

test("resolve: two passing through each other on single track, caught in sight (you moved), the later is moved out of sight", () => {
  const ts = [train(4020, 1, 30), train(4000, -1, 90)]; // (passed, but still overlapping: 20 m apart)
  resolve(line, ts, [3990, 7990]);
  expect(ts[1].t.along).toBeGreaterThan(7990);
  expect(ts[0].t.along).toBe(4020);
  // in a loop they're on their own roads: left alone
  const inLoop = [train(10020, 1, 30), train(10000, -1, 90)];
  resolve(line, inLoop, [8000, 12000]);
  expect(inLoop[1].t.along).toBe(10000);
});

test("an oncoming train far out of sight isn't held: the one in sight is gone long before it could get there", () => {
  // the up train past the loop, in sight; the down train 6 km beyond the edge of sight. Held there, it'd stand
  // miles off for nothing, and once it had stood a while be put on past what you can see: never seen at all
  // (Harlech's down trains, held from beyond Barmouth by each up train leaving Harlech's loop)
  const ls = limits(line, [train(10500, 1), train(18000, -1)], [8000, 12000]);
  expect(ls).toEqual([undefined, undefined]);
  // coming up to the edge of sight, it's held as before
  expect(limits(line, [train(10500, 1), train(13000, -1)], [8000, 12000])[1]).toBe(13000);
});
