import { expect, test } from "vitest";
import { builtShare, fitGarden, houseAt } from "./gardenFit";
import { gardenPlots } from "./gardens";

// a 6 m plot running north (-z) from a wall along z = 0: at(s, t) = (s, -t)
const plot = { x: 0, z: 0, dx: 1, dz: 0, width: 6, depth: 12 };
const box = (x0: number, z0: number, x1: number, z1: number) => [x0, z0, x1, z0, x1, z1, x0, z1];
const end = (g: ReturnType<typeof fitGarden>) => g && gardenPlots(g).at(0, g.depth)[1];

test("a garden that fits its house is left as it is", () => {
  expect(fitGarden(plot, houseAt([box(0, 0, 6, 8)]))).toEqual(plot);
});

test("a house standing further out or further back: the garden starts at its wall, its far fence where it was", () => {
  const out = fitGarden(plot, houseAt([box(-1, -1.5, 7, 8)]))!, back = fitGarden(plot, houseAt([box(-1, 1.5, 7, 8)]))!;
  expect(out.z).toBeCloseTo(-1.5, 0);
  expect(back.z).toBeCloseTo(1.5, 0);
  expect([end(out), end(back)].map((z) => Math.round(z!))).toEqual([-12, -12]);
});

test("another house across the far end: the garden stops short of it", () => {
  const g = fitGarden(plot, houseAt([box(0, 0, 6, 8), box(3, -14, 9, -9)]))!;
  expect(g.depth).toBeLessThan(9);
  expect(g.depth).toBeGreaterThan(8);
});

test("no house at its foot, or no room left: no garden", () => {
  expect(fitGarden(plot, houseAt([]))).toBeUndefined();
  expect(fitGarden(plot, houseAt([box(0, 0, 6, 8), box(-1, -20, 7, -2)]))).toBeUndefined();
});

test("how much of an outline is built on already", () => {
  const house = houseAt([box(0, 0, 6, 8)]);
  expect(builtShare(box(0, 0, 6, 8), house)).toBe(1);
  expect(builtShare(box(3, 0, 9, 8), house)).toBeCloseTo(0.5);
  expect(builtShare(box(20, 0, 26, 8), house)).toBe(0);
});
