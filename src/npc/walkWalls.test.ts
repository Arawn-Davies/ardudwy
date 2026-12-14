import { expect, test } from "vitest";
import { buildWalkGraph } from "./pedestrians";
import { buildObstacleIndex, insideAny } from "../world/obstacles";
import { HOPPABLE, worldSolidParts, worldSolids } from "../world/worldSolids";

// a 10 m square "castle wall" footprint, from x 40 to 50
const wall = [40, -5, 50, -5, 50, 5, 40, 5];
const index = buildObstacleIndex([wall], 256);
const inside = (x: number, z: number) => insideAny(x, z, index);

test("insideAny: in a footprint or not", () => {
  expect(inside(45, 0)).toBe(true);
  expect(inside(30, 0)).toBe(false);
});

test("a footpath through a wall is left out of the walk; a street beside one, and a path clear of it, are kept", () => {
  const g = buildWalkGraph(
    [
      { id: "1:0", kind: "footway", width: 2, points: [0, 0, 30, 0, 60, 0, 90, 0] }, // through it, 30 to 60
      { id: "2:0", kind: "footway", width: 2, points: [0, 20, 30, 20] },
      { id: "3:0", kind: "residential", width: 6, points: [30, 0, 60, 0] }, // a street there: kept as mapped
    ],
    inside,
  );
  const a = g.find(30, 0)!, b = g.find(60, 0)!;
  expect(g.neighbours(g.find(0, 0)!)).toContain(a); // before the wall: kept
  expect(g.neighbours(b)).toContain(g.find(90, 0)!); // after it: kept
  expect(g.neighbours(g.find(0, 20)!)).toContain(g.find(30, 20)!); // clear of it: kept
  // 30 to 60 only by the street, not the footway through the wall (one link, from the street)
  expect(g.neighbours(a).filter((n) => n === b)).toHaveLength(1);
  const footOnly = buildWalkGraph([{ id: "1:0", kind: "footway", width: 2, points: [0, 0, 30, 0, 60, 0, 90, 0] }], inside);
  expect(footOnly.neighbours(footOnly.find(30, 0)!)).not.toContain(footOnly.find(60, 0)!);
});

test("the world's solids: buildings first, then the fences you hop, then the rest", () => {
  const world = {
    solid: [wall],
    roads: [],
    barriers: [
      { kind: "fence", points: [0, 100, 10, 100] },
      { kind: "wall", points: [0, 200, 10, 200] },
      { kind: "barbed", points: [0, 300, 10, 300] },
    ],
    trees: [5, 400, 1],
  };
  const parts = worldSolidParts(world, 256);
  expect(parts.buildings).toEqual([wall]);
  expect(parts.fences.length).toBeGreaterThan(0);
  expect(parts.fences.every((f) => f[1] > 99 && f[1] < 101 || (f[1] > 299 && f[1] < 301))).toBe(true);
  expect(parts.rest.some((f) => f[1] > 199 && f[1] < 201)).toBe(true); // the wall: not hopped
  expect(worldSolids(world, 256)).toEqual([...parts.buildings, ...parts.fences, ...parts.rest]);
  expect(HOPPABLE.has("hedge")).toBe(false);
});
