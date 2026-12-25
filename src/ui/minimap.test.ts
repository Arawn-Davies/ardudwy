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
import { SHAPES_BELOW } from "./mapShapes";
import { BIG_RANGE_MAX, BIG_RANGE_MIN, bigRangeMax, scaleLength, zoomRange } from "./minimap";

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
  expect(foundRange(roads, { x: 30000, z: 20 })).toBe(SHAPES_BELOW);
});

test("the sea close in: each region's own, none in the country between them", async () => {
  const { seaOf } = await import("./minimap");
  // 12 cells of 100 m: the first region's ground 0 to 400 with sea at 0; the second's 800 to 1200; nothing known between
  const ground = (x: number) => (x < 100 ? 0 : x < 400 ? 20 : x >= 900 && x < 1100 ? 30 : undefined);
  const cells = (parts: { x0: number; z0: number; x1: number; z1: number }[] | undefined) =>
    [...seaOf({ cols: 12, rows: 1, cell: 100, x0: 0, z0: 0, ground, seaLevel: 0, parts })];
  // (one region: what isn't known, joined to the sea, is sea; here it's shut off by the land)
  expect(cells(undefined)).toEqual([1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const wet = (x: number) => (x < 100 ? 20 : x < 400 ? 0 : x >= 900 && x < 1100 ? 30 : undefined);
  const both = [...seaOf({ cols: 12, rows: 1, cell: 100, x0: 0, z0: 0, ground: wet, seaLevel: 0, parts: [{ x0: 0, z0: 0, x1: 600, z1: 100 }, { x0: 800, z0: 0, x1: 1200, z1: 100 }] })];
  // (the first's sea runs on to its own edge, 600, and stops there)
  expect(both).toEqual([2, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0]);
});

test("the map of several regions is as fine as a canvas on a phone can be", async () => {
  const { mapScale } = await import("./minimap");
  const extent = { x0: -43264, z0: -64768, x1: 161280, z1: 48384 };
  const s = mapScale(extent, 3);
  const pixels = Math.ceil((extent.x1 - extent.x0) * s) * Math.ceil((extent.z1 - extent.z0) * s);
  expect(pixels).toBeLessThan(16_700_000);
  expect(s).toBeGreaterThan(0.026);
  expect(mapScale(extent, 1)).toBeCloseTo(Math.sqrt(BAKE_PIXELS / ((extent.x1 - extent.x0) * (extent.z1 - extent.z0))), 6);
});

test("the corner map is drawn at the screen's own resolution, up to twice (a phone's was soft)", async () => {
  const { cornerDensity } = await import("./minimap");
  expect(cornerDensity(1)).toBe(1);
  expect(cornerDensity(2)).toBe(2);
  expect(cornerDensity(3)).toBe(2);
  expect(cornerDensity(1.5)).toBe(1.5);
  expect(cornerDensity(0.8)).toBe(1); // (zoomed out in the browser)
  expect(cornerDensity(undefined)).toBe(1);
});
