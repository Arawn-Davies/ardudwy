import { describe, expect, it, test } from "vitest";
import { type Spans, buildObstacleIndex, buildTopIndex, inTheWay, moveBody, resolve, topUnder } from "./obstacles";

const house = [0, 0, 10, 0, 10, 8, 0, 8]; // x 0..10, z 0..8
const index = (...footprints: number[][]) => buildObstacleIndex(footprints, 256);

test("someone well clear of a building is not moved", () =>
  expect(resolve(-5, 4, 0.4, index(house))).toEqual({ x: -5, z: 4 }));

test("someone touching a wall is held their own radius away from it", () => {
  const p = resolve(-0.1, 4, 0.4, index(house));
  expect(p.x).toBeCloseTo(-0.4);
  expect(p.z).toBeCloseTo(4);
});

test("someone who has stepped just inside is put back outside the nearest wall", () => {
  const p = resolve(0.3, 4, 0.4, index(house));
  expect(p.x).toBeCloseTo(-0.4);
  expect(p.z).toBeCloseTo(4);
  const q = resolve(5, 7.8, 0.4, index(house));
  expect(q.x).toBeCloseTo(5);
  expect(q.z).toBeCloseTo(8.4);
});

test("walking along a wall slides rather than sticks", () => {
  const p = resolve(3, -0.2, 0.4, index(house));
  expect(p.x).toBeCloseTo(3); // no movement along the wall
  expect(p.z).toBeCloseTo(-0.4);
});

test("a corner pushes away from the corner", () => {
  const p = resolve(-0.2, -0.2, 0.4, index(house));
  expect(Math.hypot(p.x, p.z)).toBeCloseTo(0.4);
  expect(p.x).toBeLessThan(0);
  expect(p.z).toBeLessThan(0);
});

test("the gap between two buildings does not trap or admit you", () => {
  const next = [10.5, 0, 20, 0, 20, 8, 10.5, 8]; // a 0.5 m gap, narrower than a person
  const idx = index(house, next);
  const p = resolve(10.25, 4, 0.4, idx);
  const inside = (q: { x: number; z: number }) =>
    (q.x > 0 && q.x < 10 && q.z > 0 && q.z < 8) || (q.x > 10.5 && q.x < 20 && q.z > 0 && q.z < 8);
  expect(inside(p)).toBe(false);
  expect(Number.isFinite(p.x) && Number.isFinite(p.z)).toBe(true);
});

test("buildings in neighbouring chunks are found", () => {
  const far = [300, 300, 310, 300, 310, 308, 300, 308];
  const idx = index(house, far);
  const out = resolve(305, 304, 0.4, idx); // dead centre of the far building
  expect(out.z < 300 || out.z > 308 || out.x < 300 || out.x > 310).toBe(true);
  // a building straddling a chunk edge still blocks from the other side
  const straddle = [250, 0, 262, 0, 262, 8, 250, 8];
  const p = resolve(261.9, 4, 0.4, index(straddle));
  expect(p.x).toBeCloseTo(262.4);
});

test("a clockwise footprint blocks just the same", () => {
  const cw = [0, 0, 0, 8, 10, 8, 10, 0];
  expect(resolve(0.3, 4, 0.4, index(cw)).x).toBeCloseTo(-0.4);
});

test("standing exactly on a wall line still ends up outside", () => {
  const p = resolve(0, 4, 0.4, index(house));
  expect(Math.abs(p.x + 0.4) < 1e-6 || Math.abs(p.x - 0.4) < 1e-6).toBe(true);
});

test("resolve hands back a position that isn't finite (its cell loop would never end)", async () => {
  const { buildObstacleIndex, resolve } = await import("./obstacles");
  const index = buildObstacleIndex([[0, 0, 10, 0, 10, 10, 0, 10]], 256);
  expect(resolve(Infinity, Infinity, 1, index)).toEqual({ x: Infinity, z: Infinity });
});

describe("solids as blocks with a bottom and a top: one rule for your body", () => {
  const cell = (x: number, z: number) => [x, z, x + 1, z, x + 1, z + 1, x, z + 1];
  const wall = [-2, -40, 2, -40, 2, -10, -2, -10];
  const passage = [-2, -50, 2, -50, 2, -40, -2, -40];
  const spans: Spans = new Map([
    [wall, { bottom: -Infinity, top: 11.5 }],
    [passage, { bottom: 13, top: 20 }],
  ]);
  it("a wall from the ground is in your way on the ground, not up on its top", () => {
    expect(inTheWay(spans, 10)(wall)).toBe(true);
    expect(inTheWay(spans, 11.5)(wall)).toBe(false);
    expect(inTheWay(spans, 11.2)(wall)).toBe(false); // (a step below your feet: you're up on it)
  });
  it("a passage: walked under on the ground, in your way beside its masonry, not on its top", () => {
    expect(inTheWay(spans, 10)(passage)).toBe(false); // (your head under its lintel)
    expect(inTheWay(spans, 11.5)(passage)).toBe(true); // (up on the wall-walk beside it)
    expect(inTheWay(spans, 20)(passage)).toBe(false);
  });
  it("a solid with no span (a wall, a fence, a trunk) is always in your way", () => {
    expect(inTheWay(spans, 1000)([0, 0, 1, 0, 1, 1, 0, 1])).toBe(true);
  });
  it("a move into a block of 1 m cells along the seam between two rows ends clear of them all", () => {
    const cells: number[][] = [];
    for (let x = -6; x < 0; x++) for (let z = -2; z < 2; z++) cells.push(cell(x, z));
    const index = buildObstacleIndex(cells, 8);
    const tall: Spans = new Map(cells.map((f) => [f, { bottom: -Infinity, top: 30 }]));
    for (const z of [0, 1, -1, 0.5]) {
      const to = moveBody({ x: 0.31, z }, { x: -0.2, z }, 0.3, index, tall, 10);
      expect(to.x, `along z ${z}: clear of the block's face (x 0)`).toBeGreaterThanOrEqual(0.29);
    }
  });
});

describe("standing on the castle's cells", () => {
  const cell = (x: number, z: number) => [x, z, x + 1, z, x + 1, z + 1, x, z + 1];
  it("holds you on the seam between two cells", () => {
    const tops = buildTopIndex([cell(0, 0), cell(1, 0)], [20, 20], 8);
    expect(topUnder(1, 0.5, 20, tops)).toBe(20);
    expect(topUnder(1.0000001, 0.5, 20, tops)).toBe(20);
  });
  it("is the wall-walk under you beside a tower that stands higher", () => {
    const tops = buildTopIndex([cell(0, 0), cell(1, 0)], [20, 26], 8); // you on the first, the tower the second
    expect(topUnder(0.9, 0.5, 20, tops)).toBe(20);
  });
});

test("sectors' indices merged and taken away again: the same as one index of what's held", async () => {
  const { buildObstacleIndex, mergeIndex, takeFromIndex, SOLID_CHUNK } = await import("./obstacles");
  const sq = (x: number, z: number, s = 4) => [x, z, x + s, z, x + s, z + s, x, z + s];
  const a = [sq(0, 0), sq(30, 5), sq(31, 40, 0.5)];
  const b = [sq(35, 10), sq(90, 90), sq(33, 2, 0.6)];
  const held = buildObstacleIndex([], SOLID_CHUNK);
  const ia = buildObstacleIndex(a, SOLID_CHUNK), ib = buildObstacleIndex(b, SOLID_CHUNK);
  mergeIndex(held, ia);
  mergeIndex(held, ib);
  const both = buildObstacleIndex([...a, ...b], SOLID_CHUNK);
  const norm = (m: Map<string, number[][]>) => [...m].map(([k, v]) => [k, v.map((f) => f.join()).sort()]).sort();
  expect(norm(held.chunks)).toEqual(norm(both.chunks));
  expect(norm(held.fine)).toEqual(norm(both.fine));
  takeFromIndex(held, ia);
  expect(norm(held.chunks)).toEqual(norm(ib.chunks));
  expect(norm(held.fine)).toEqual(norm(ib.fine));
});
