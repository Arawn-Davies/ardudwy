import { expect, test } from "vitest";
import { mergeSectors } from "./port";

const sq = (x: number) => [x, 0, x + 5, 0, x + 5, 5, x, 5];

test("the held sectors merged: each kind of solid together (buildings, fences, the rest), decks joined, a road once", () => {
  const road = { id: "1:0", kind: "residential", width: 4, points: [0, 0, 5000, 0] };
  const a = { footprints: [sq(0), sq(10), sq(20)], built: 1, fenced: 1, tops: [6], bottoms: [-Infinity], decks: { road: [0, 0, 1, 0, 5, 5, 2] }, roads: [road], buildings: [{ id: 1 }] };
  const b = { footprints: [sq(4100), sq(4110)], built: 1, fenced: 0, tops: [9], bottoms: [2.5], decks: { road: [4100, 0, 4101, 0, 6, 6, 2], level: [1, 1, 2, 2, 0, 0, 1] }, roads: [road, { ...road, id: "2:0" }], buildings: [{ id: 2 }] };
  const m = mergeSectors([a, b]);
  expect(m.solids.footprints).toEqual([sq(0), sq(4100), sq(10), sq(20), sq(4110)]);
  expect([m.solids.built, m.solids.fenced]).toEqual([2, 1]);
  expect(m.solids.tops).toEqual([6, 9]);
  expect(m.solids.bottoms).toEqual([-Infinity, 2.5]);
  expect(m.decks.road).toEqual([0, 0, 1, 0, 5, 5, 2, 4100, 0, 4101, 0, 6, 6, 2]);
  expect(m.decks.level).toEqual([1, 1, 2, 2, 0, 0, 1]);
  expect(m.roads.map((r) => r.id)).toEqual(["1:0", "2:0"]);
  expect(m.buildings).toEqual([{ id: 1 }, { id: 2 }]);
});
