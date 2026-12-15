import * as THREE from "three";
import { expect, test } from "vitest";
import { buildCoach } from "./busService";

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
