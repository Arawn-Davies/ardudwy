import { expect, test } from "vitest";
import { openSea, ownGround, plainEdge } from "./joinedPicture";

const COAST = [0xe4, 0xd8, 0xb0, 255], LAND = [0x3f, 0x5a, 0x35, 255], SEA = [0x3d, 0x6a, 0x8a, 255], ROAD = [0xd9, 0xd6, 0xcf, 255];
/** A row of pixels 100 m apart, from x 0. */
const row = (...px: number[][]) => new Uint8ClampedArray(px.flat());
const pixels = (d: Uint8ClampedArray) => Array.from({ length: d.length / 4 }, (_, i) => [...d.slice(i * 4, i * 4 + 4)]);
const at = { x0: 0, z0: 0, scale: 0.01, width: 5 };
// (world 0 up to x 300, world 1 beyond it, no ground past x 1000)
const worldAt = (x: number, z: number) => (z < -300 || z > 300 || x < 0 || x > 1000 ? -1 : x < 300 ? 0 : 1);

test("no coast where another region's ground goes on; a coast by the sea is kept", () => {
  const d = row(COAST, SEA, COAST, LAND, LAND);
  ownGround(d, at, 0, 0, worldAt, false);
  expect(pixels(d)).toEqual([COAST, SEA, LAND, LAND, LAND]);
});

test("a region joined on is drawn over its own ground alone", () => {
  const d = row(SEA, SEA, COAST, ROAD, COAST);
  ownGround(d, at, 0, 1, worldAt, true);
  expect(pixels(d).map((p) => p[3])).toEqual([0, 0, 0, 255, 255]);
  expect(pixels(d)[3]).toEqual(ROAD);
  expect(pixels(d)[4]).toEqual(LAND); // (its edge, 150 m from the first's)
});

test("a strip further down the picture is read where it lies", () => {
  const d = row(ROAD, ROAD, ROAD, ROAD, ROAD);
  ownGround(d, at, 9, 1, worldAt, true); // (z 950: no ground)
  expect(pixels(d).every((p) => p[3] === 0)).toBe(true);
});

test("the open sea at a picture's side, up to the first land", () => {
  expect(openSea(row(SEA, SEA, COAST, LAND, ROAD, SEA))).toBe(2);
  expect(openSea(row(LAND, SEA))).toBe(0);
});

test("the map's outermost pixels, carried on past its edges, are land or sea and nothing else", () => {
  const d = row(SEA, ROAD, COAST, LAND);
  plainEdge(d);
  expect(pixels(d)).toEqual([SEA, LAND, LAND, LAND]);
});

test("the first region's sea stops at another's ground, and at the pixel beside it: a line of it showed through", () => {
  // (x 50 to 450: world 1 from x 300)
  const d = row(SEA, SEA, SEA, SEA, ROAD);
  ownGround(d, at, 0, 0, worldAt, false);
  expect(pixels(d)).toEqual([SEA, SEA, LAND, LAND, ROAD]);
  // and a joined region's own, beside the first's
  const e = row(SEA, SEA, SEA, SEA, SEA);
  ownGround(e, at, 0, 1, worldAt, true);
  expect(pixels(e).slice(3)).toEqual([LAND, SEA]);
});
