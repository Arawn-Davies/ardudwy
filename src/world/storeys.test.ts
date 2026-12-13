import { expect, test } from "vitest";
import type { Building } from "./buildings";
import { STOREY, floorLevel, floorUnder, planOf } from "./storeys";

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
