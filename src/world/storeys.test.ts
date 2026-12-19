import { describe, expect, it, test } from "vitest";
import { type Building, roofOf } from "./buildings";
import { STOREY, buildingOnFloor, floorLevel, floorUnder, planOf } from "./storeys";

// a 10 m by 6 m house, door in the middle of the south wall (z = 6)
const house = (top: number, door: [number, number] = [5, 6]): Building => ({
  id: 1,
  base: 0,
  top,
  points: [0, 0, 10, 0, 10, 6, 0, 6],
  kind: "house",
  door,
});

test("the ground floor sits on the highest ground under the building, never below its base", () => {
  expect(floorLevel(house(8), (x) => x * 0.2)).toBeCloseTo(2.03);
  expect(floorLevel({ ...house(8), base: 5 }, () => 1)).toBeCloseTo(5.03);
});

test("a building has as many storeys as it has rows of windows", () => {
  expect(planOf(house(3.6), () => 0).storeys).toBe(1); // a bungalow
  expect(planOf(house(7.5), () => 0).storeys).toBe(2);
  expect(planOf(house(10.5), () => 0).storeys).toBe(3);
});

test("a building of more than one storey has stairs inside it, clear of the front door", () => {
  const p = planOf(house(7.5), () => 0);
  const s = p.stairs!;
  expect(s).toBeDefined();
  const ends = [
    { x: s.x, z: s.z },
    { x: s.x + s.ux * s.run, z: s.z + s.uz * s.run },
  ];
  for (const e of ends) {
    for (const side of [-1, 1]) {
      const x = e.x + s.vx * (s.width / 2) * side;
      const z = e.z + s.vz * (s.width / 2) * side;
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(10);
      expect(z).toBeGreaterThan(0);
      expect(z).toBeLessThan(6);
    }
    expect(Math.hypot(e.x - 5, e.z - 6)).toBeGreaterThan(1.5);
  }
  expect(planOf(house(3.6), () => 0).stairs).toBeUndefined();
});

test("walking up the stairs climbs a storey, and the upper floor holds you once you step off", () => {
  const p = planOf(house(7.5), () => 0);
  const s = p.stairs!;
  const at = (t: number) => ({ x: s.x + s.ux * s.run * t, z: s.z + s.uz * s.run * t });
  let y = p.floor0;
  for (let t = 0; t <= 1.001; t += 0.05) {
    const q = at(t);
    y = floorUnder(p, q.x, q.z, y);
  }
  expect(y).toBeCloseTo(p.floor0 + STOREY, 1);
  // off the top onto the landing, then across the upper floor
  const top = at(1.15);
  y = floorUnder(p, top.x, top.z, y);
  expect(y).toBeCloseTo(p.floor0 + STOREY, 1);
  // and on the ground floor, walking past the foot of the stairs, you stay down
  expect(floorUnder(p, 5, 4.5, p.floor0)).toBeCloseTo(p.floor0);
});

test("coming down the stairs brings you back to the ground floor", () => {
  const p = planOf(house(7.5), () => 0);
  const s = p.stairs!;
  let y = p.floor0 + STOREY;
  for (let t = 1; t >= -0.001; t -= 0.05) y = floorUnder(p, s.x + s.ux * s.run * t, s.z + s.uz * s.run * t, y);
  expect(y).toBeCloseTo(p.floor0, 1);
});

describe("buildingOnFloor: a building's height measured up from its floor (on a slope, its highest ground)", () => {
  // a house 6 m tall by its map (base 0), on ground rising 3 m across it
  const house = { id: 1, base: 0, top: 6, points: [0, 0, 8, 0, 8, 6, 0, 6], kind: "house", door: [4, 6] as [number, number] };
  const slope = (_x: number, z: number) => 3 - z / 2; // (3 at its back, z 0; 0 at its front, z 6)
  it("is raised by its floor's height over its base, so its rooms keep the height it's mapped with", () => {
    const b = buildingOnFloor(house, slope);
    const floor0 = planOf(b, slope).floor0;
    expect(b.base).toBe(0);
    expect(b.top).toBeCloseTo(6 + (floor0 - 0.03), 5);
    expect(roofOf(b).eaves - floor0).toBeCloseTo(roofOf(house).eaves - house.base - 0.03, 5);
  });
  it("is left as it is on level ground", () => {
    expect(buildingOnFloor(house, () => 0).top).toBeCloseTo(6, 5);
  });
});

test("a low building keeps a room's height of wall above its floor, its roof flatter (a bungalow on a slope)", () => {
  const bungalow = { id: 2, base: 0, top: 4.2, points: [0, 0, 8, 0, 8, 6, 0, 6], kind: "yes", door: [4, 6] as [number, number] };
  const slope = (_x: number, z: number) => 1 - z / 6;
  const b = buildingOnFloor(bungalow, slope);
  expect(roofOf(b).eaves - planOf(b, slope).floor0).toBeGreaterThanOrEqual(2.3);
});

test("a building with a door you go in by is at least a room's height over its floor, however short it's mapped", () => {
  const shed = { id: 3, base: 0, top: 2.1, points: [0, 0, 4, 0, 4, 3, 0, 3], kind: "yes", door: [2, 3] as [number, number] };
  const level = () => 0;
  const b = buildingOnFloor(shed, level);
  expect(roofOf(b).eaves - planOf(b, level).floor0).toBeGreaterThanOrEqual(2.3);
  const { door: _, ...noDoor } = shed;
  expect(buildingOnFloor(noDoor, level).top, "(no door: as mapped)").toBe(2.1);
});

test("a building measured from its floor keeps that floor whatever ground it's read with (the ports' coarser floor too)", () => {
  const house = { id: 4, base: 0, top: 6, points: [0, 0, 8, 0, 8, 6, 0, 6], kind: "house", door: [4, 6] as [number, number] };
  const fine = (_x: number, z: number) => 2 - z / 3;
  const b = buildingOnFloor(house, fine);
  const coarse = () => 1.4; // (another reading of the same slope)
  expect(floorLevel(b, coarse)).toBeCloseTo(floorLevel(b, fine), 6);
  expect(planOf(b, coarse).floor0).toBeCloseTo(planOf(b, fine).floor0, 6);
});

test("on a very steep plot the floor's no more than a flight of 12 steps (2.4 m) above the street at its door", () => {
  // the ground rising 9 m across it, its door on the low side (z 6)
  const cliff = { id: 5, base: 0, top: 6, points: [0, 0, 8, 0, 8, 6, 0, 6], kind: "house", door: [4, 6] as [number, number] };
  const steep = (_x: number, z: number) => 9 - z * 1.5;
  const b = buildingOnFloor(cliff, steep);
  expect((b as Building).floor! - steep(4, 6)).toBeLessThanOrEqual(2.4 + 1e-6);
  expect(roofOf(b).eaves - planOf(b, steep).floor0).toBeGreaterThanOrEqual(2.3);
});

test("a door is no more steps above the road's edge than fit in front of it before the road", async () => {
  const { buildingOnFloor } = await import("./storeys");
  // a house up a slope, its uphill ground 3 m above the street at its door
  const house: Building = { id: 1, base: 0, top: 8, kind: "house", door: [5, 0], points: [0, 0, 10, 0, 10, 8, 0, 8] };
  const slope = (_x: number, z: number) => z * 0.375;
  // all the room it likes: as before, up to a flight of 2.4 m
  expect(buildingOnFloor(house, slope).floor).toBeCloseTo(2.4, 6);
  // the road's edge 1.2 m from the door: four steps of 0.2 m fit (0.28 m treads), so the door's 0.8 m up
  expect(buildingOnFloor(house, slope, () => 0.8).floor).toBeCloseTo(0.8, 6);
  // straight onto the road: level with it
  expect(buildingOnFloor(house, slope, () => 0).floor).toBeCloseTo(0, 6);
});
