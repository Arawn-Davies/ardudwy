import { expect, test } from "vitest";
import { collect } from "./pickups";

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

test("loot by road: each road's own (the same whatever else is held), at its points, about as much as before", async () => {
  const { lootByRoad, indoorsByBuilding, LOOT_PER_POINT } = await import("./pickups");
  const street = (id: string, x: number) => ({ id, kind: "residential", width: 6, points: Array.from({ length: 40 }, (_, k) => [x, k * 10]).flat() });
  const roads = Array.from({ length: 300 }, (_, k) => street(`${k}:0`, k * 30));
  const all = lootByRoad(roads, 99);
  const some = lootByRoad(roads.slice(50, 90), 99);
  const of = (list: { key: string; x: number; z: number }[], prefix: string) => list.filter((p) => p.key.startsWith(prefix)).map((p) => [p.key, p.x, p.z]);
  for (const r of roads.slice(50, 90)) {
    expect(of(some.pickups, `${r.id}#`)).toEqual(of(all.pickups, `${r.id}#`));
    expect(of(some.cash, `${r.id}#`)).toEqual(of(all.cash, `${r.id}#`));
    expect(of(some.weapons, `${r.id}#`)).toEqual(of(all.weapons, `${r.id}#`));
  }
  const points = 300 * 40;
  expect(all.pickups.length / points).toBeGreaterThan(LOOT_PER_POINT.pickups * 0.6);
  expect(all.pickups.length / points).toBeLessThan(LOOT_PER_POINT.pickups * 1.4);
  // real substances, cash a pound to a hundred, at the road's own points, not on main roads
  for (const p of all.pickups) expect(["cannabis", "cocaine", "speed", "mdma", "ketamine", "heroin", "lsd", "mushrooms"]).toContain(p.id);
  for (const c of all.cash) expect(Number.isInteger(c.amount) && c.amount >= 1 && c.amount <= 100).toBe(true);
  expect(all.pickups.every((p) => p.x % 30 === 0 && p.z % 10 === 0)).toBe(true);
  expect(lootByRoad([{ id: "9:0", kind: "primary", width: 8, points: [0, 0, 500, 0] }], 99).pickups).toEqual([]);
  // indoors: a building's own chance, by its id
  const houses = Array.from({ length: 200 }, (_, k) => ({ id: k, points: [k * 20, 0, k * 20 + 8, 0, k * 20 + 8, 8, k * 20, 8], door: [k * 20 + 4, 0] as [number, number] }));
  const inA = indoorsByBuilding(houses, () => 0, 0.33, 4321);
  const inB = indoorsByBuilding(houses.slice(100), () => 0, 0.33, 4321);
  expect(inB.map((p) => p.key)).toEqual(inA.filter((p) => Number(p.key.slice(2)) >= 100).map((p) => p.key));
  expect(inA.length).toBeGreaterThan(40);
  expect(inA.length).toBeLessThan(95);
});
