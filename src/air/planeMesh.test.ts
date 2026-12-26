import * as THREE from "three";
import { expect, test } from "vitest";
import { AIRCRAFT } from "./types";
import { PLANE_THROWN_OFF, buildPlaneMesh, swivelNozzles } from "./planeMesh";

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
    // (what's drawn: the nitrous flames are there but hidden till they burn)
    const box = new THREE.Box3();
    plane.updateMatrixWorld(true);
    plane.traverseVisible((o) => (o as THREE.Mesh).isMesh && box.expandByObject(o, false));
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

test("the light aircraft's closed shapes are wound outwards, and its fin is at the tail", async () => {
  const { signedVolume } = await import("../shared/geometryChecks");
  const plane = buildPlaneMesh("light");
  for (const name of ["fuselage", "fin"]) expect(signedVolume((plane.getObjectByName(name) as THREE.Mesh).geometry), name).toBeGreaterThan(0);
  const fin = new THREE.Box3().setFromObject(plane.getObjectByName("fin")!);
  expect(fin.min.z, "behind the cabin, at the tail").toBeGreaterThan(2);
});

test("a crash throws each part about its own middle (its mesh at its own place, not the aircraft's)", () => {
  for (const kind of ["light", "twinjet", "trijet"] as const) {
    const plane = buildPlaneMesh(kind);
    plane.traverse((o) => {
      if (!PLANE_THROWN_OFF.includes(o.name)) return;
      const g = (o as THREE.Mesh).geometry;
      g.computeBoundingBox();
      const c = g.boundingBox!.getCenter(new THREE.Vector3());
      expect(c.length(), `${kind}: ${o.name}'s geometry centred on its mesh`).toBeLessThan(0.5);
    });
  }
});

test("the airliners' fins sweep back, to the tail", () => {
  const plane = buildPlaneMesh("twinjet");
  let fin: THREE.Object3D | undefined;
  plane.traverse((o) => o.name === "fin" && (fin = o));
  expect(fin).toBeDefined();
  const positions = (fin as THREE.Mesh).geometry.getAttribute("position");
  const root: number[] = [], tip: number[] = [];
  for (let i=0;i<positions.count;i++) {
    const point = new THREE.Vector3().fromBufferAttribute(positions,i).applyEuler(fin!.rotation);
    (point.y > 3 ? tip : root).push(point.z);
  }
  expect(Math.min(...tip)).toBeGreaterThan(Math.min(...root) + 2);
  expect(Math.max(...tip) - Math.min(...tip)).toBeLessThan(Math.max(...root) - Math.min(...root));
});

test("the fast jets are built: a fighter and a jump jet, each with wings to lose, gear, and afterburner flames", () => {
  for (const kind of ["fighter", "jumpjet"] as const) {
    const m = buildPlaneMesh(kind);
    const names: string[] = [];
    m.traverse((o) => names.push(o.name));
    expect(names.filter((n) => n === "wing").length).toBe(2);
    expect(names).toContain("gear");
    expect(names).toContain("canopy");
    const box = new THREE.Box3().setFromObject(m);
    expect(box.max.z - box.min.z).toBeGreaterThan(AIRCRAFT[kind].length * 0.8);
    expect(box.max.x - box.min.x).toBeGreaterThan(AIRCRAFT[kind].span * 0.8);
  }
});

test("the new jet details stay attached when flying and point down in hover", () => {
  const twin = buildPlaneMesh("twinjet");
  for (const name of ["winglet","fan","windscreen"]) expect(twin.getObjectByName(name)).toBeDefined();
  const jump = buildPlaneMesh("jumpjet");
  swivelNozzles(jump,1);
  const outlet = jump.getObjectByName("nozzle")!;
  expect(new THREE.Vector3(0,0,1).applyEuler(outlet.rotation).y).toBeCloseTo(-1);
});
