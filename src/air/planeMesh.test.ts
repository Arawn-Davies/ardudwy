import * as THREE from "three";
import { expect, test } from "vitest";
import { AIRCRAFT } from "./types";
import { PLANE_THROWN_OFF, buildPlaneMesh } from "./planeMesh";

test("the light aircraft is modelled: a shaped fuselage, struts, gear on the ground, a spinner and two blades", () => {
  const plane = buildPlaneMesh("light");
  for (const name of ["fuselage", "struts", "gear", "spinner", "windows"]) expect(plane.getObjectByName(name), name).toBeDefined();
  const box = new THREE.Box3().setFromObject(plane);
  expect(box.min.y, "its wheels on the ground (the origin's its gear height up)").toBeCloseTo(-AIRCRAFT.light.gear, 1);
  const size = box.getSize(new THREE.Vector3());
  expect(size.x).toBeCloseTo(AIRCRAFT.light.span, 0);
  expect(size.z).toBeGreaterThan(7.5);
  expect(size.z).toBeLessThan(8.6);
  // the fuselage tapers: narrower at the tail than at the cabin
  const f = (plane.getObjectByName("fuselage") as THREE.Mesh).geometry.getAttribute("position");
  let cabin = 0, tail = 0;
  for (let k = 0; k < f.count; k++) {
    if (Math.abs(f.getZ(k) + 1.9) < 0.1) cabin = Math.max(cabin, Math.abs(f.getX(k))); // (the cabin's section)
    if (f.getZ(k) > 3) tail = Math.max(tail, Math.abs(f.getX(k)));
  }
  expect(tail).toBeLessThan(cabin * 0.5);
});

test("its parts a crash throws clear are still there to throw", () => {
  const plane = buildPlaneMesh("light");
  for (const name of ["wing", "tailplane", "propeller"]) expect(plane.getObjectByName(name), name).toBeDefined();
  expect(PLANE_THROWN_OFF).toContain("propeller");
});

test("the airliners are modelled: swept wings, pylons, a window line, and their gear on the ground", () => {
  for (const kind of ["twinjet", "trijet"] as const) {
    const plane = buildPlaneMesh(kind);
    for (const name of ["wing", "tailplane", "engine", "gear", "windows", "pylons"]) expect(plane.getObjectByName(name), `${kind}: ${name}`).toBeDefined();
    const box = new THREE.Box3().setFromObject(plane);
    expect(box.min.y, `${kind}: its wheels on the ground`).toBeCloseTo(-AIRCRAFT[kind].gear, 0);
    expect(box.getSize(new THREE.Vector3()).x, `${kind}: its span`).toBeCloseTo(AIRCRAFT[kind].span, -1);
  }
});

test("the propeller turns with the engine running (fast at full throttle), and stands still with it off", async () => {
  const { spinPropeller } = await import("./planeMesh");
  const plane = buildPlaneMesh("light");
  const prop = plane.getObjectByName("propeller")!;
  spinPropeller(plane, 0, 1 / 60);
  expect(prop.rotation.z).toBe(0);
  spinPropeller(plane, 1, 1 / 60);
  expect(Math.abs(prop.rotation.z)).toBeGreaterThan(0.5); // (a blur: well over a turn a second)
  expect(() => spinPropeller(buildPlaneMesh("twinjet"), 1, 1 / 60)).not.toThrow();
});
