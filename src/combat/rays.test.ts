import { expect, test } from "vitest";
import { buildObstacleIndex } from "../world/obstacles";
import { firstHit, lineOfSight } from "./rays";

const flat = () => 0;
const nobody: { x: number; z: number; y: number }[] = [];

test("a shot hits the first person along its line", () => {
  const people = [
    { x: 0, z: -20, y: 0 },
    { x: 0, z: -10, y: 0 },
    { x: 5, z: -5, y: 0 },
  ];
  const hit = firstHit({ x: 0, y: 0.8, z: 0 }, { x: 0, y: 0, z: -1 }, 50, people, flat, undefined);
  expect(hit).toEqual({ kind: "person", index: 1, distance: expect.closeTo(9.65, 1) }); // (10 m off, less a life-size body's 0.35 m)
});

test("a shot over someone's head misses them", () => {
  const up = { x: 0, y: 0.5, z: -1 };
  const len = Math.hypot(up.y, up.z);
  const hit = firstHit({ x: 0, y: 1.5, z: 0 }, { x: 0, y: up.y / len, z: up.z / len }, 50, [{ x: 0, z: -10, y: 0 }], flat, undefined);
  expect(hit.kind).toBe("nothing");
});

test("a wall between stops the shot", () => {
  const walls = buildObstacleIndex([[-5, -6, 5, -6, 5, -5, -5, -5]], 256);
  const hit = firstHit({ x: 0, y: 1.5, z: 0 }, { x: 0, y: 0, z: -1 }, 50, [{ x: 0, z: -10, y: 0 }], flat, walls);
  expect(hit.kind).toBe("wall");
  expect(hit.distance).toBeCloseTo(5);
});

test("rising ground stops the shot", () => {
  const hill = (_x: number, z: number) => (z < -8 ? 5 : 0);
  const hit = firstHit({ x: 0, y: 1.5, z: 0 }, { x: 0, y: 0, z: -1 }, 50, [{ x: 0, z: -10, y: 5 }], hill, undefined);
  expect(hit.kind).toBe("ground");
});

test("nothing in range is a miss", () =>
  expect(firstHit({ x: 0, y: 1.5, z: 0 }, { x: 1, y: 0, z: 0 }, 30, nobody, flat, undefined).kind).toBe("nothing"));

test("line of sight is blocked by buildings and not by open ground", () => {
  const walls = buildObstacleIndex([[-5, -6, 5, -6, 5, -5, -5, -5]], 256);
  expect(lineOfSight(0, 0, 0, -10, walls)).toBe(false);
  expect(lineOfSight(0, 0, 10, 0, walls)).toBe(true);
  expect(lineOfSight(0, 0, 0, -10, undefined)).toBe(true);
});
