import { expect, test } from "vitest";
import { buildWalkGraph } from "../npc/pedestrians";
import { collect, scatterPickups } from "./pickups";

const g = buildWalkGraph([{ id: "1:0", kind: "residential", width: 4, points: [0, 0, 50, 0, 100, 0, 150, 0] }]);

test("packets are scattered on the streets, the same way every time", () => {
  const a = scatterPickups(g, 3, 7);
  expect(a).toEqual(scatterPickups(g, 3, 7));
  expect(a).toHaveLength(3);
  for (const p of a) {
    expect(["cannabis", "cocaine", "speed", "mdma", "ketamine", "heroin", "lsd", "mushrooms"]).toContain(p.id);
    expect(Math.abs(p.z)).toBeLessThan(4);
  }
});

test("walking over a packet picks it up, once", () => {
  const packs = [{ id: "cocaine" as const, x: 10, z: 0, taken: false }];
  expect(collect(packs, 30, 0, 1)).toEqual([]);
  expect(collect(packs, 10.5, 0.3, 1)).toEqual(["cocaine"]);
  expect(collect(packs, 10.5, 0.3, 1)).toEqual([]);
});
