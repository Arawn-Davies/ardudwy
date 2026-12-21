import * as THREE from "three";
import { expect, test } from "vitest";
import { CLUTTER, buildClutterGeometry, placeClutter } from "./clutter";
import type { Building } from "./buildings";

const house = (id: number, x: number): Building => ({ id, base: 0, top: 7, points: [x, 0, x + 8, 0, x + 8, 6, x, 6], kind: "house", door: [x + 4, 6] });
const street = Array.from({ length: 400 }, (_, i) => house(i + 1, i * 20));

test("there's a range of things, from the everyday to the bizarre", () => {
  const tiers = new Set(CLUTTER.map((c) => c.tier));
  expect([...tiers].sort()).toEqual(["bizarre", "normal", "odd"]);
  expect(CLUTTER.filter((c) => c.tier === "normal").length).toBeGreaterThanOrEqual(6);
  expect(CLUTTER.filter((c) => c.tier === "bizarre").length).toBeGreaterThanOrEqual(6);
});

test("about half of houses have something out front, mostly ordinary, now and then bizarre", () => {
  const items = placeClutter(street, 5);
  expect(items.length).toBeGreaterThan(300 * 0.5);
  expect(items.length).toBeLessThan(400 * 1.2);
  const tier = (id: string) => CLUTTER.find((c) => c.id === id)!.tier;
  const normal = items.filter((i) => tier(i.id) === "normal").length;
  const bizarre = items.filter((i) => tier(i.id) === "bizarre").length;
  expect(normal / items.length).toBeGreaterThan(0.55);
  expect(bizarre).toBeGreaterThan(0);
  expect(bizarre / items.length).toBeLessThan(0.15);
  expect(placeClutter(street, 5)).toEqual(items); // the same street every time
});

test("things stand outside, near the front door but not in front of it", () => {
  for (const it of placeClutter(street, 9)) {
    const h = street.find((b) => b.id === it.building)!;
    const [dx, dz] = h.door!;
    expect(it.z).toBeGreaterThan(6.3); // out past the front wall
    expect(Math.hypot(it.x - dx, it.z - dz)).toBeLessThan(4.5);
    expect(Math.abs(it.x - dx)).toBeGreaterThan(0.9); // to one side of the doorway
  }
});

test("only homes, and only those with a front door", () => {
  const shops = street.map((b) => ({ ...b, kind: "retail" }));
  expect(placeClutter(shops, 5)).toHaveLength(0);
  expect(placeClutter(street.map((b) => ({ ...b, door: undefined })), 5)).toHaveLength(0);
});

test("every kind of thing has a model of a sensible size, standing on the ground", () => {
  for (const c of CLUTTER) {
    const g = buildClutterGeometry(c.id);
    g.computeBoundingBox();
    const size = g.boundingBox!.getSize(new THREE.Vector3());
    expect(Math.max(size.x, size.y, size.z), c.id).toBeGreaterThan(0.2);
    expect(Math.max(size.x, size.y, size.z), c.id).toBeLessThan(3.5);
    expect(g.boundingBox!.min.y, c.id).toBeGreaterThanOrEqual(-0.01);
    expect(g.getAttribute("color"), c.id).toBeDefined();
  }
});

test("what's outside a house is its own: the same whichever other houses are loaded with it (a sector come or gone)", () => {
  const house = (id: number, x: number) => ({ id, base: 0, top: 6, kind: "house", door: [x + 5, 0] as [number, number], points: [x, 0, x + 10, 0, x + 10, 8, x, 8] });
  const street = Array.from({ length: 40 }, (_, i) => house(1000 + i, i * 20));
  const all = placeClutter(street, 2026);
  const some = placeClutter(street.filter((_, i) => i % 3 === 0), 2026);
  for (const p of some) expect(all.find((q) => q.building === p.building)).toEqual(p);
  expect(some.length).toBeGreaterThan(0);
});
