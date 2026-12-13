import { expect, test } from "vitest";
import { buildObstacleIndex, resolve } from "./obstacles";
import { lineSolids, postSolid } from "./solids";

test("a fence becomes thin solid strips along its length, so you can't walk through it", () => {
  const fence = [0, 0, 10, 0, 10, 10]; // two straight runs
  const strips = lineSolids(fence, 0.15);
  expect(strips).toHaveLength(2);
  const index = buildObstacleIndex(strips, 256);
  const pushed = resolve(5, 0.05, 0.3, index); // standing in the fence
  expect(Math.abs(pushed.z)).toBeGreaterThan(0.4);
  expect(resolve(5, 3, 0.3, index)).toEqual({ x: 5, z: 3 }); // well clear: untouched
});

test("a stretch can be left out (where the map has a wall across a road)", () => {
  const wall = [0, 0, 10, 0, 20, 0];
  expect(lineSolids(wall, 0.3, (x) => x > 12)).toHaveLength(1);
});

test("a lamppost or a tree trunk is a small solid square you walk round", () => {
  const index = buildObstacleIndex([postSolid(3, 3, 0.15)], 256);
  const at = resolve(3.05, 3, 0.3, index);
  expect(Math.hypot(at.x - 3, at.z - 3)).toBeGreaterThan(0.4);
});

test("the skip test is told each stretch's ends as well as its middle", () => {
  const seen: number[][] = [];
  lineSolids([0, 0, 10, 0], 0.2, (...args) => (seen.push(args), false));
  expect(seen).toEqual([[5, 0, 0, 0, 10, 0]]);
});
