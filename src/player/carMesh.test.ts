import * as THREE from "three";
import { expect, test } from "vitest";
import { TRACK, WHEELBASE } from "./car";
import { buildCarMesh } from "./carMesh";

test("the car is a small city car: about 2.9 m long, 1.3 m wide and 1.45 m tall", () => {
  // (what's drawn: not the nitrous flames, hidden until it burns)
  const car = buildCarMesh();
  car.updateMatrixWorld(true);
  const box = new THREE.Box3();
  car.traverseVisible((o) => (o as THREE.Mesh).isMesh && box.expandByObject(o, false));
  const size = box.getSize(new THREE.Vector3());
  expect(size.z).toBeCloseTo(2.93, 1);
  expect(size.x).toBeGreaterThan(1.2);
  expect(size.x).toBeLessThan(1.45);
  expect(size.y).toBeGreaterThan(1.38);
  expect(size.y).toBeLessThan(1.52); // a person of 1.77 m stands a head above it
});

test("its wheels are where the car model steers from", () => {
  expect(WHEELBASE).toBeCloseTo(1.9, 1);
  expect(TRACK).toBeCloseTo(1.13, 1);
});

test("it's modelled, not two boxes: sloped bonnet, lights front and back, plates, mirrors, wheels with rims", () => {
  const car = buildCarMesh();
  for (const name of ["headlights", "taillights", "plates", "mirrors", "bumpers", "grille"]) expect(car.getObjectByName(name), name).toBeDefined();
  let rims = 0;
  car.traverse((o) => o.name.startsWith("rim") && rims++);
  expect(rims).toBe(4);
  // the bonnet slopes down to the nose: the body's top is lower at the front than at the windscreen's foot
  const body = car.getObjectByName("shell")!.children[0] as THREE.Mesh;
  body.geometry.computeBoundingBox();
  const p = body.geometry.getAttribute("position");
  let noseTop = -Infinity, scuttle = -Infinity;
  for (let k = 0; k < p.count; k++) {
    if (p.getZ(k) < -1.3) noseTop = Math.max(noseTop, p.getY(k));
    if (Math.abs(p.getZ(k) + 0.6) < 0.1) scuttle = Math.max(scuttle, p.getY(k));
  }
  expect(noseTop).toBeLessThan(scuttle - 0.1);
});

test("no gap between the glass and the body: the glass's foot dips below the body's top all along", async () => {
  const { crossings } = await import("../shared/geometryChecks");
  const car = buildCarMesh();
  const glass = (car.getObjectByName("glass") as THREE.Mesh).geometry;
  const body = (car.getObjectByName("shell")!.children[0] as THREE.Mesh).geometry;
  for (const z of [-0.5, 0, 0.5, 0.9, 1.1]) {
    const g = crossings(glass, 0.2, z), b = crossings(body, 0.2, z);
    expect(g.length && b.length, `both crossed at z ${z}`).toBeTruthy();
    expect(g[0], `the glass's foot at z ${z}`).toBeLessThanOrEqual(b[b.length - 1] + 1e-6);
  }
});
