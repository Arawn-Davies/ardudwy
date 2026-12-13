import { expect, test } from "vitest";
import { bridgeGeometry, buildBridges, deckAt } from "./bridges";

// an estuary: ground 6 m on the west bank (x <= 0) and 10 m on the east bank (x >= 100), 0 between
const ground = (x: number) => (x <= 0 ? 6 : x >= 100 ? 10 : 0);

test("a bridge's deck runs straight from the ground at one end to the ground at the other", () => {
  const b = buildBridges([{ points: [0, 0, 100, 0], width: 7 }], ground, 0);
  expect(deckAt(b, 0, 0)).toBeCloseTo(6, 5);
  expect(deckAt(b, 50, 0)).toBeCloseTo(8, 5);
  expect(deckAt(b, 100, 0)).toBeCloseTo(10, 5);
  // along a bend too, by distance along it
  const bent = buildBridges([{ points: [0, 0, 50, 0, 50, 50], width: 7 }], (x, z) => (z >= 50 ? 10 : x <= 0 ? 6 : 0), 0);
  expect(deckAt(bent, 50, 0)).toBeCloseTo(8, 5);
});

test("only on the deck: off its sides there's no deck", () => {
  const b = buildBridges([{ points: [0, 0, 100, 0], width: 7 }], ground, 0);
  expect(deckAt(b, 50, 3)).toBeDefined();
  expect(deckAt(b, 50, 4)).toBeUndefined();
  expect(deckAt(b, 150, 0)).toBeUndefined();
});

test("a deck never dips to the water: at least 3 m above the sea", () => {
  const low = buildBridges([{ points: [0, 0, 100, 0], width: 7 }], () => -1, 0);
  expect(deckAt(low, 50, 0)).toBeCloseTo(3, 5);
});

test("a bridge is drawn as a deck slab under the road with piers down to the ground", () => {
  const lines = [{ points: [0, 0, 100, 0], width: 7 }];
  const b = buildBridges(lines, ground, 0);
  const g = bridgeGeometry(b, ground);
  g.computeBoundingBox();
  const box = g.boundingBox!;
  // the slab spans the bridge, just under the deck (10 m at the east end)
  expect(box.min.x).toBeLessThanOrEqual(0.5);
  expect(box.max.x).toBeGreaterThanOrEqual(99.5);
  expect(box.max.y).toBeLessThanOrEqual(10);
  // piers reach down to the river bed (0 m)
  expect(box.min.y).toBeLessThanOrEqual(0.01);
});
