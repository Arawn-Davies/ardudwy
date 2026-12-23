import { expect, test } from "vitest";
import { BAKE_PIXELS, foundRange, mapImageFits, toMap } from "./minimap";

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
import { BIG_DETAIL_BELOW, BIG_RANGE_MAX, BIG_RANGE_MIN, bigRangeMax, scaleLength, zoomRange } from "./minimap";

test("the scale bar keeps growing as the map zooms out, to 100 km", () => {
  expect(scaleLength(1800)).toBe(500);
  expect(scaleLength(12000)).toBe(5000);
  expect(scaleLength(40000)).toBe(10000);
  expect(scaleLength(100000)).toBe(20000);
  expect(scaleLength(400000)).toBe(100000);
});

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

// --- the whole region's map picture (the bake's map.png) ---
test("the bake's map picture is used only if it is of this world's extent, at the bake's scale (a stale one is left)", () => {
  const extent = { x0: -2048, z0: -1024, x1: 2048, z1: 1024 }; // 4096 x 2048 m: under the pixel budget, 1 px/m
  expect(mapImageFits({ width: 4096, height: 2048 }, extent)).toBe(true);
  expect(mapImageFits({ width: 4096, height: 1800 }, extent)).toBe(false); // (before an area was added)
  const big = { x0: 0, z0: 0, x1: 40000, z1: 30000 }; // over the budget: the scale comes down to fit
  const s = Math.sqrt(BAKE_PIXELS / (40000 * 30000));
  expect(mapImageFits({ width: Math.ceil(40000 * s), height: Math.ceil(30000 * s) }, big)).toBe(true);
});

test("the large map zooms out to the whole region, however big (a county: Gogledd Cymru 135 km across)", () => {
  const extent = { x0: -43000, z0: -65000, x1: 92000, z1: 38000 };
  let r = 1800;
  for (let i = 0; i < 80; i++) r = zoomRange(r, -1, bigRangeMax(extent));
  expect(r).toBeGreaterThanOrEqual(135000);
  expect(bigRangeMax({ x0: 0, z0: 0, x1: 3000, z1: 3000 })).toBe(BIG_RANGE_MAX); // (a small one: the region's own)
});

test("past the map's edges its edge is carried on (the sea goes on out to sea, not land)", async () => {
  const { drawCarried } = await import("./minimap");
  const calls: number[][] = [];
  const g = { drawImage: (_i: unknown, ...a: number[]) => void calls.push(a.map((v) => +v.toFixed(2))) };
  // a 100 x 50 picture, the view 20 px over its left edge and 10 below its bottom, drawn at twice the size
  drawCarried(g, { width: 100, height: 50 }, -20, 0, 100, 60, 200, 120);
  expect(calls).toContainEqual([0, 0, 1, 50, 0, 0, 40, 100]); // (the left column, stretched over the 20 px past it)
  expect(calls).toContainEqual([0, 0, 80, 50, 40, 0, 160, 100]); // (the picture itself)
  expect(calls).toContainEqual([0, 49, 80, 1, 40, 100, 160, 20]); // (the bottom row, carried on down)
  expect(calls).toContainEqual([0, 49, 1, 1, 0, 100, 40, 20]); // (and the corner)
  expect(calls).toHaveLength(4);
  calls.length = 0;
  drawCarried(g, { width: 100, height: 50 }, 10, 5, 20, 20, 40, 40);
  expect(calls).toEqual([[10, 5, 20, 20, 0, 0, 40, 40]]); // (inside it: just the picture)
});

test("a place found is shown close in where its streets are loaded, else from where the whole map's picture is used", () => {
  const roads = [{ points: [0, 0, 100, 0], name: "High Street", kind: "residential", width: 5 }] as Parameters<typeof foundRange>[0];
  expect(foundRange(roads, { x: 50, z: 20 })).toBe(450);
  expect(foundRange(roads, { x: 30000, z: 20 })).toBe(BIG_DETAIL_BELOW);
});
