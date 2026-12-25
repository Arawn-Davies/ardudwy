import { expect, test } from "vitest";
import * as THREE from "three";
import { type LeftBike, bikesByRoad, slideBike } from "./bikes";

const street = (id: string, points: number[], kind = "residential") => ({ id, kind, width: 5, points });

test("bicycles are left at the edge of ordinary streets, on the tarmac, facing along them", () => {
  const roads = [street("1", [0, 0, 1000, 0])];
  const bikes = bikesByRoad(roads, 10, 7);
  expect(bikes.length).toBeGreaterThan(3);
  for (const b of bikes) {
    expect(Math.abs(Math.abs(b.z) - 2.0)).toBeLessThan(0.01); // half a metre in from the edge of the 5 m street
    expect(Math.abs(Math.sin(b.heading))).toBeCloseTo(1, 5); // along the street (east or west)
  }
});

test("they're spread out along a street, never two within 40 m", () => {
  const bikes = bikesByRoad([street("1", [0, 0, 2000, 0])], 40, 3);
  expect(bikes.length).toBeGreaterThan(10);
  for (let i = 0; i < bikes.length; i++)
    for (let j = i + 1; j < bikes.length; j++) expect(Math.hypot(bikes[i].x - bikes[j].x, bikes[i].z - bikes[j].z)).toBeGreaterThanOrEqual(40);
});

test("not on main roads, tracks or footpaths, and the same every time", () => {
  const roads = [street("1", [0, 0, 1000, 0], "primary"), street("2", [0, 100, 1000, 100], "footway")];
  expect(bikesByRoad(roads, 10, 1)).toEqual([]);
  const quiet = [street("3", [0, 0, 1000, 0])];
  expect(bikesByRoad(quiet, 10, 5)).toEqual(bikesByRoad(quiet, 10, 5));
});

test("a road's own bikes: the same whatever else is held (a sector come or gone moves none), about as many a km as before", async () => {
  const { bikesByRoad, BIKES_PER_KM } = await import("./bikes");
  const street = (id: string, x: number) => ({ id, kind: "residential", width: 6, points: [x, 0, x, 400, x + 300, 700] });
  const roads = Array.from({ length: 400 }, (_, k) => street(`${k}:0`, k * 50));
  const all = bikesByRoad(roads, BIKES_PER_KM, 11);
  const some = bikesByRoad(roads.slice(100, 140), BIKES_PER_KM, 11);
  // each road's bikes the same, held with the rest or alone
  const of = (list: { road: string; x: number; z: number }[], id: string) => list.filter((b) => b.road === id).map((b) => [b.x, b.z]);
  for (const r of roads.slice(100, 140)) expect(of(some, r.id)).toEqual(of(all, r.id));
  // about BIKES_PER_KM a km of street (400 roads of 824 m)
  const km = (400 * 824) / 1000;
  expect(all.length / km).toBeGreaterThan(BIKES_PER_KM * 0.7);
  expect(all.length / km).toBeLessThan(BIKES_PER_KM * 1.3);
  // a bike's key is its road's and its place on it: the game keeps track of each by it
  expect(new Set(all.map((b) => b.key)).size).toBe(all.length);
});

test("left at speed, a bike goes down and slides on along the road, and stops at a wall", () => {
  const left = () => ({ x: 0, z: 0, heading: 0, mesh: new THREE.Group(), slide: { vx: 0, vz: -12, spin: 2, down: 0 } }) as LeftBike;
  const run = (b: LeftBike, solid = (x: number, z: number) => ({ x, z })) => {
    for (let t = 0; t < 6 && b.slide; t += 1 / 60) slideBike(b, 1 / 60, () => 3, solid);
    return b;
  };
  const b = run(left());
  expect(b.slide).toBeUndefined();
  expect(b.z).toBeLessThan(-10);
  expect(b.z).toBeGreaterThan(-16);
  const m = b.mesh as THREE.Group;
  expect(m.rotation.z).toBeGreaterThan(1.3); // on its side
  expect(m.position.y).toBeCloseTo(3.2);
  expect(run(left(), (x, z) => ({ x, z: Math.max(z, -4) })).z).toBeGreaterThan(-4.01);
});
