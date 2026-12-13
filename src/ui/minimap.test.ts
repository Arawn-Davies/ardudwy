import { expect, test } from "vitest";
import { toMap } from "./minimap";

test("the player is at the middle of the map", () =>
  expect(toMap(100, -50, { x: 100, z: -50 }, 300, 200)).toEqual({ px: 100, py: 100 }));

test("north is up and east is right", () => {
  const north = toMap(100, -80, { x: 100, z: -50 }, 300, 200); // 30 m north
  expect(north.px).toBe(100);
  expect(north.py).toBeCloseTo(100 - (30 / 300) * 200);
  const east = toMap(130, -50, { x: 100, z: -50 }, 300, 200);
  expect(east.px).toBeCloseTo(100 + (30 / 300) * 200);
});

// --- zooming the large map ---
import { BIG_DETAIL_BELOW, BIG_RANGE_MAX, BIG_RANGE_MIN, zoomRange } from "./minimap";

test("the large map zooms in and out between a street and the whole coast, a step at a time", () => {
  expect(zoomRange(1800, 1)).toBeLessThan(1800); // in
  expect(zoomRange(1800, -1)).toBeGreaterThan(1800); // out
  let r = 1800;
  for (let i = 0; i < 50; i++) r = zoomRange(r, 1);
  expect(r).toBe(BIG_RANGE_MIN);
  for (let i = 0; i < 50; i++) r = zoomRange(r, -1);
  expect(r).toBe(BIG_RANGE_MAX);
  expect(BIG_RANGE_MIN).toBeLessThanOrEqual(250); // close enough to pick out each house
  expect(BIG_RANGE_MAX).toBeGreaterThanOrEqual(10000); // far enough to see Llanbedr and Talsarnau
  expect(BIG_DETAIL_BELOW).toBeGreaterThan(BIG_RANGE_MIN);
});
