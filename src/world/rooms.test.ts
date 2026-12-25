import { expect, test } from "vitest";
import type { Building } from "./buildings";
import { pubNamesOf, glimpsed } from "./rooms";

test("a pub's building takes the game's name for it everywhere (the Lion Hotel is Yr Hebog, inside and out)", () => {
  const lion: Building = { id: 967247967, base: 0, top: 8, points: [0, 0, 10, 0, 10, 8, 0, 8], kind: "retail", name: "Lion Hotel", door: [5, 8] };
  const names = pubNamesOf([lion]);
  expect(names.get(lion.id)).toBe("Yr Hebog");
  expect(lion.name).toBe("Yr Hebog");
  expect(lion.kind).toBe("pub");
});

test("the rooms seen from outside are the nearest buildings' with walls: never a canopy's, open on every side", () => {
  const at = (id: number, x: number, kind = "house") => ({ id, kind, points: [x, 0, x + 5, 0, x + 5, 5, x, 5], base: 0, top: 6 });
  const all = [at(1, 30), at(2, 10, "roof"), at(3, 12), at(4, 20), at(5, 90), at(6, 5, "carport")];
  expect(glimpsed(all, { x: 0, z: 0 }, 2).map((b) => b.id)).toEqual([3, 4]);
  expect(glimpsed(all, { x: 0, z: 0 }, 9, 3).map((b) => b.id)).toEqual([4, 1]); // (not the one you're in)
});
