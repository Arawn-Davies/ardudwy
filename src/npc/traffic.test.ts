import { expect, test } from "vitest";
import type { Road } from "../world/roads";
import { RAM_FAST, buildDriveGraph, densityAt, laneOffset, ramTraffic, spawnVehicle, stepTraffic, vehiclePose } from "./traffic";

// a long main road west to east, a side street north from its middle, and a footpath
const roads: Road[] = [
  { id: "1:0", kind: "primary", width: 7, points: [0, 0, 200, 0, 400, 0] },
  { id: "2:0", kind: "residential", width: 5, points: [200, 0, 200, -150] },
  { id: "3:0", kind: "footway", width: 1.5, points: [0, 20, 400, 20] },
];
const g = buildDriveGraph(roads);
let seed = 11;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

test("cars drive on roads, not footpaths", () => {
  expect(g.count).toBe(4);
  expect(g.find(0, 20)).toBeUndefined();
  expect(g.neighbours(g.find(200, 0)!).length).toBe(3);
});

test("traffic is heavy by day, at its busiest at rush hour, and light at night", () => {
  expect(densityAt(3 * 60)).toBeLessThan(0.2);
  expect(densityAt(13 * 60)).toBeGreaterThan(0.6);
  expect(densityAt(8 * 60 + 30)).toBeGreaterThanOrEqual(densityAt(13 * 60));
  expect(densityAt(17 * 60 + 30)).toBeGreaterThanOrEqual(densityAt(13 * 60));
  expect(densityAt(23 * 60)).toBeLessThan(densityAt(20 * 60));
});

test("they keep left, as in Britain", () => {
  const v = spawnVehicle(g, g.find(0, 0)!, g.find(200, 0)!, rand);
  const p = vehiclePose(v, g);
  // driving east (+x), the left is north (-z)
  expect(p.z).toBeLessThan(-1);
  expect(p.z).toBeGreaterThan(-3.5);
  expect(laneOffset(roads[1].width)).toBeLessThan(2.5);
});

test("a car drives along the road at about the speed limit, and turns at junctions", () => {
  const v = spawnVehicle(g, g.find(0, 0)!, g.find(200, 0)!, rand);
  const seen = new Set<number>();
  for (let i = 0; i < 600; i++) {
    stepTraffic([v], g, 0.1, rand, []);
    seen.add(v.to);
    const p = vehiclePose(v, g);
    const onMain = Math.abs(p.z) < 4 && p.x > -4 && p.x < 404;
    const onSide = Math.abs(p.x - 200) < 4 && p.z < 4 && p.z > -154;
    expect(onMain || onSide).toBe(true);
  }
  expect(v.speed).toBeLessThanOrEqual(20);
  expect(seen.size).toBeGreaterThan(1);
});

test("a car behind another keeps its distance", () => {
  const a = spawnVehicle(g, g.find(0, 0)!, g.find(200, 0)!, rand);
  const b = spawnVehicle(g, g.find(0, 0)!, g.find(200, 0)!, rand);
  a.along = 30;
  a.speed = 0;
  a.parked = 1e9; // stopped
  b.along = 0;
  b.speed = 13;
  for (let i = 0; i < 100; i++) stepTraffic([a, b], g, 0.1, rand, []);
  expect(a.along - b.along).toBeGreaterThan(5);
});

test("a car stops for someone in the road ahead", () => {
  const v = spawnVehicle(g, g.find(0, 0)!, g.find(200, 0)!, rand);
  v.along = 0;
  v.speed = 13;
  const person = { x: 40, z: -1.8 };
  for (let i = 0; i < 100; i++) stepTraffic([v], g, 0.1, rand, [person]);
  const p = vehiclePose(v, g);
  expect(p.x).toBeLessThan(40 - 3);
  expect(v.speed).toBeLessThan(0.5);
});

// an indestructible car (God Mode) ploughing through the traffic
const sitting = () => {
  const v = spawnVehicle(g, g.find(0, 0)!, g.find(200, 0)!, rand);
  v.along = 100;
  return v;
};

test("rammed slowly by an indestructible car, a car is shoved clear of it and stops there", () => {
  const vs = [sitting()];
  const at = vehiclePose(vs[0], g);
  const wrecked = ramTraffic(vs, g, { x: at.x, z: at.z + 1, speed: 5 }, 0.9);
  expect(wrecked).toEqual([]);
  const now = vehiclePose(vs[0], g);
  expect(Math.hypot(now.x - at.x, now.z - (at.z + 1))).toBeGreaterThanOrEqual(0.9 + 1.3 - 1e-6); // (clear of you)
  expect(vs[0].parked).toBeGreaterThan(0);
});

test("rammed fast, it's wrecked (for the game to blow up and take off the road)", () => {
  const vs = [sitting(), sitting()];
  vs[1].along = 150; // (far off: untouched)
  const at = vehiclePose(vs[0], g);
  expect(ramTraffic(vs, g, { x: at.x + 1, z: at.z, speed: -RAM_FAST - 1 }, 0.9)).toEqual([0]);
});

test("a car not touched is left alone", () => {
  const vs = [sitting()];
  const at = vehiclePose(vs[0], g);
  expect(ramTraffic(vs, g, { x: at.x + 10, z: at.z, speed: 40 }, 0.9)).toEqual([]);
  expect(vs[0].parked).toBe(0);
  expect(vehiclePose(vs[0], g)).toEqual(at);
});

test("a shoved car, when it drives on, eases back into its lane", () => {
  const vs = [sitting()];
  const at = vehiclePose(vs[0], g);
  ramTraffic(vs, g, { x: at.x, z: at.z + 1, speed: 5 }, 0.9);
  expect(vs[0].off).toBeDefined();
  for (let i = 0; i < 60 * 20; i++) stepTraffic(vs, g, 1 / 60, rand, []);
  expect(vs[0].off).toBeUndefined();
});
