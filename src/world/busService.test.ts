import * as THREE from "three";
import { expect, test } from "vitest";
import { boardSpots, buildCoach } from "./busService";
import { parseRailway } from "./railway";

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

test("a departure board stands beside the line and faces across it (it stands still: not turned to the camera)", () => {
  // a line running north (-z), a station beside it
  const rail = parseRailway({ line: [0, 0, 0, -200], stations: [{ name: "A", x: 6, z: -100 }] });
  const [spot] = boardSpots(rail);
  // beside the station, 5 m from it across the line
  expect(Math.hypot(spot.x - 6, spot.z + 100)).toBeCloseTo(5, 5);
  // its face across the line: its normal (sin, cos of facing) east-west, square to the track (north-south)
  expect(Math.abs(Math.sin(spot.facing))).toBeCloseTo(1, 5);
  expect(Math.cos(spot.facing)).toBeCloseTo(0, 5);
});
