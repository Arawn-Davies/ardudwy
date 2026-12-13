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

// --- packets indoors ---
import { scatterIndoors } from "./pickups";

const homes = Array.from({ length: 300 }, (_, i) => ({ id: i + 1, base: 0, top: 7, points: [i * 20, 0, i * 20 + 8, 0, i * 20 + 8, 6, i * 20, 6], door: [i * 20 + 4, 6] as [number, number] }));

test("about a third of the buildings you can enter hide a packet or two, on the floor inside", () => {
  const inside = scatterIndoors(homes, () => 1.5, 0.33, 8);
  const buildings = new Set(inside.map((p) => Math.floor(p.x / 20)));
  expect(buildings.size / homes.length).toBeGreaterThan(0.25);
  expect(buildings.size / homes.length).toBeLessThan(0.42);
  for (const p of inside) {
    const i = Math.floor(p.x / 20);
    expect(p.x).toBeGreaterThan(i * 20 + 0.8);
    expect(p.x).toBeLessThan(i * 20 + 7.2);
    expect(p.z).toBeGreaterThan(0.8);
    expect(p.z).toBeLessThan(5.2);
    expect(p.y).toBeCloseTo(1.5);
    expect(p.indoors).toBe(true);
  }
  expect(scatterIndoors(homes, () => 1.5, 0.33, 8)).toEqual(inside);
  expect(scatterIndoors(homes.map((h) => ({ ...h, door: undefined })), () => 1.5, 0.33, 8)).toHaveLength(0);
});
