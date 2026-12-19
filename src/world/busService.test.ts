import * as THREE from "three";
import { expect, test } from "vitest";
import { boardSpots, buildCoach } from "./busService";
import { nearestAlong, parseRailway, trackAt } from "./railway";

test("the coach and the bus are modelled: on six wheels, a windscreen and a destination blind, lights, mirrors and a door", () => {
  for (const bus of [false, true]) {
    const c = buildCoach(bus);
    let wheels = 0;
    c.traverse((o) => o.name === "wheel" && wheels++);
    expect(wheels, bus ? "bus" : "coach").toBe(6);
    for (const name of ["windscreen", "destination", "headlights", "taillights", "mirrors", "door"]) expect(c.getObjectByName(name), name).toBeDefined();
    const size = new THREE.Box3().setFromObject(c).getSize(new THREE.Vector3());
    expect(size.z).toBeCloseTo(11.5, 0);
    expect(new THREE.Box3().setFromObject(c).min.y).toBeCloseTo(0, 1);
  }
});

test("the coach's body is wound outwards", async () => {
  const { signedVolume } = await import("../shared/geometryChecks");
  const c = buildCoach(false);
  expect(signedVolume((c.children[0] as THREE.Mesh).geometry)).toBeGreaterThan(0);
});

test("a departure board stands beside the line, on the station's side, and faces across it towards the track", () => {
  // a line running north (-z), a station beside it to the east, no platform mapped
  const rail = parseRailway({ line: [0, 0, 0, -200], stations: [{ name: "A", x: 6, z: -100 }] });
  const [spot] = boardSpots(rail);
  expect(spot.x).toBeGreaterThan(2.5); // (off the track, on the station's side)
  expect(spot.z).toBeCloseTo(-100, 0);
  // its face across the line, towards the track: its normal (sin, cos of facing) points west
  expect(Math.sin(spot.facing)).toBeCloseTo(-1, 5);
  expect(Math.cos(spot.facing)).toBeCloseTo(0, 5);
});

const realRail = Object.values(import.meta.glob("../../public/regions/gogledd-cymru/railway.json", { eager: true, import: "default" }))[0];
test.skipIf(!realRail)("a departure board stands on its platform, not on the track", () => {
  const r = parseRailway(realRail);
  for (const b of boardSpots(r)) {
    for (const road of [r, ...r.loops]) {
      const a = nearestAlong(road, b.x, b.z), p = trackAt(road, a);
      expect(Math.hypot(b.x - p.x, b.z - p.z), b.name).toBeGreaterThanOrEqual(2.5);
    }
  }
});
