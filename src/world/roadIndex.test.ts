import { expect, test } from "vitest";
import { buildRoadIndex, onRoad } from "./roadIndex";

const road = (kind: string, width: number, points: number[]) => ({ id: "1:0", kind, width, points });
const street = road("residential", 5, [0, 0, 100, 0]);

test("a point on the carriageway is on the road", () => {
  const idx = buildRoadIndex([street], 256);
  expect(onRoad(50, 0, idx)).toBe(true);
  expect(onRoad(50, 2.4, idx)).toBe(true);
  expect(onRoad(50, -2.4, idx)).toBe(true);
});

test("a point beyond the kerb or past the end is not", () => {
  const idx = buildRoadIndex([street], 256);
  expect(onRoad(50, 3, idx)).toBe(false);
  expect(onRoad(-4, 0, idx)).toBe(false);
  expect(onRoad(500, 500, idx)).toBe(false);
});

test("footpaths and steps do not count as road for a car", () => {
  const idx = buildRoadIndex([road("footway", 1.5, [0, 0, 100, 0]), road("steps", 1.5, [0, 10, 100, 10])], 256);
  expect(onRoad(50, 0, idx)).toBe(false);
  expect(onRoad(50, 10, idx)).toBe(false);
});

test("tracks count", () =>
  expect(onRoad(50, 0, buildRoadIndex([road("track", 2.5, [0, 0, 100, 0])], 256))).toBe(true));

test("a road crossing a chunk edge is found from both sides", () => {
  const idx = buildRoadIndex([road("residential", 5, [200, 10, 300, 10])], 256);
  expect(onRoad(210, 10, idx)).toBe(true);
  expect(onRoad(290, 10, idx)).toBe(true);
  expect(onRoad(256, 11, idx)).toBe(true);
});

test("a diagonal road is measured across, not along the axes", () => {
  const idx = buildRoadIndex([road("residential", 4, [0, 0, 100, 100])], 256);
  expect(onRoad(50, 50, idx)).toBe(true);
  expect(onRoad(51.3, 48.7, idx)).toBe(true); // 1.84 m off the centre line
  expect(onRoad(52, 48, idx)).toBe(false); // 2.83 m off
});
