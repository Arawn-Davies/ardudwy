import { expect, test } from "vitest";
import { PACKS } from "../region/active";
import { type Building, parseBuildings } from "./buildings";
import { STYLES, styleOf } from "./houseStyle";

const house = (id: number, x: number, z: number, more: Partial<Building> = {}): Building =>
  ({ id, kind: "house", base: 60, top: 67, points: [x, z, x + 8, z, x + 8, z + 9, x, z + 9], ...more });

test("a house of a region joined on is built as it is on that region's own map", () => {
  const { building } = PACKS.leicestershire.look!;
  const kinds = new Set<string>();
  for (let i = 0; i < 300; i++) {
    const x = -4000 + (i % 20) * 390, z = 2000 + Math.floor(i / 20) * 510, id = 8_000_001 + i * 7919;
    const own = styleOf(house(id, x, z), building);
    expect(styleOf(house(id, x + 131072, z + 8192, { region: "leicestershire" }))).toEqual(own);
    kinds.add(own.name);
  }
  expect(kinds.size).toBeGreaterThan(5); // (streets of every kind compared, not one over and over)
});

test("a house of the first region is as it was", () => {
  const b = house(5, 60, 160);
  expect(styleOf(b)).toEqual(styleOf(house(5, 60, 160), PACKS["gogledd-cymru"].look!.building));
  expect(Object.keys(STYLES)).toContain(styleOf(b).name);
});

test("whose a building is comes through from its file", () => {
  const [a, b] = parseBuildings({ buildings: [house(1, 0, 0, { region: "leicestershire" }), house(2, 0, 0)] });
  expect(a.region).toBe("leicestershire");
  expect("region" in b).toBe(false);
});
