import { expect, test } from "vitest";
import type { Road } from "../world/roads";
import { buildDriveGraph, densityAt, laneOffset, spawnVehicle, stepTraffic, vehiclePose } from "./traffic";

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
