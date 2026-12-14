import { describe, expect, it, test } from "vitest";
import { buildObstacleIndex, buildTopIndex, resolve, topsByFootprint, topUnder, underFeet } from "./obstacles";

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

describe("standing on tops (the castle's wall-walk)", () => {
  const wall = [-2, -40, 2, -40, 2, -10, -2, -10];
  const tops = buildTopIndex([wall], [11.5], 8);
  const topOf = topsByFootprint([wall], [11.5]);
  const index = buildObstacleIndex([wall], 8);
  it("is your floor once you're up on it, not from the ground below it", () => {
    expect(topUnder(0, -20, 11.5, tops)).toBe(11.5);
    expect(topUnder(0, -20, 11.2, tops)).toBe(11.5); // (a step below your feet: still on it)
    expect(topUnder(0, -20, 10, tops)).toBe(-Infinity); // (on the ground: a wall, not a floor)
    expect(topUnder(0, -50, 12, tops)).toBe(-Infinity); // (off its end)
  });
  it("isn't in your way when you're on it, and is from the ground", () => {
    expect(resolve(0, -20, 0.3, index, underFeet(topOf, 11.5))).toEqual({ x: 0, z: -20 });
    const pushed = resolve(0, -20, 0.3, index, underFeet(topOf, 10));
    expect(Math.abs(pushed.x) > 2 || pushed.z > -10 || pushed.z < -40).toBe(true);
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
