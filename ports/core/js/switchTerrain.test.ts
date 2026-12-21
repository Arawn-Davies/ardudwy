import { expect, test } from "vitest";
import { inTowns, terrainLevels } from "./switchTerrain";

const places = [
  { kind: "town", name: "Harlech", x: 0, z: 0 },
  { kind: "village", name: "Llanbedr", x: 5000, z: 0 },
  { kind: "hamlet", name: "Pentre Gwynfryn", x: 10000, z: 0 },
  { kind: "locality", name: "Morfa", x: 15000, z: 0 },
];

test("in a town: within 1.5 km of a town or 700 m of a village; not by a hamlet or a locality", () => {
  const inTown = inTowns(places);
  expect(inTown(1400, 0)).toBe(true);
  expect(inTown(1600, 0)).toBe(false);
  expect(inTown(5000, 650)).toBe(true);
  expect(inTown(5000, 750)).toBe(false);
  expect(inTown(10000, 0)).toBe(false);
  expect(inTown(15000, 0)).toBe(false);
});

test("the Switch's terrain beyond the towns: from its second level, from right under you; in them, every level", () => {
  const levels = [{ distance: 0 }, { distance: 600 }];
  // [the level's index, from, to]
  expect(terrainLevels(levels, false)).toEqual([[0, 0, 600], [1, 600, Infinity]]);
  expect(terrainLevels(levels, true)).toEqual([[1, 0, Infinity]]);
  // (a tile with one level keeps it)
  expect(terrainLevels([{ distance: 0 }], true)).toEqual([[0, 0, Infinity]]);
});
