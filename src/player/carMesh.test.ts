import * as THREE from "three";
import { expect, test } from "vitest";
import { TRACK, WHEELBASE } from "./car";
import { buildCarMesh, DRIVER_SEAT } from "./carMesh";

test("the car is a life-size small hatchback, a Micra's size: about 3.8 m long, 1.67 m wide and 1.5 m tall", () => {
  // (what's drawn: not the nitrous flames, hidden until it burns)
  const car = buildCarMesh();
  car.updateMatrixWorld(true);
  const box = new THREE.Box3();
  car.traverseVisible((o) => (o as THREE.Mesh).isMesh && box.expandByObject(o, false));
  const size = box.getSize(new THREE.Vector3());
  expect(size.z).toBeGreaterThan(3.7);
  expect(size.z).toBeLessThan(3.9);
  expect(size.x).toBeGreaterThan(1.62);
  expect(size.x).toBeLessThan(1.95); // (its mirrors out past the body: a Micra is about 1.9 m across them)
  expect(size.y).toBeGreaterThan(1.45);
  expect(size.y).toBeLessThan(1.58); // a person of 1.77 m stands a head above it
});

test("its wheels are where the car model steers from", () => {
  expect(WHEELBASE).toBeCloseTo(2.43, 1);
  expect(TRACK).toBeCloseTo(1.47, 1);
});

test("it's modelled, not two boxes: sloped bonnet, lights front and back, plates, mirrors, wheels with rims", () => {
  const car = buildCarMesh();
  for (const name of ["headlights", "taillights", "plates", "mirrors", "bumpers", "grille"]) expect(car.getObjectByName(name), name).toBeDefined();
  let rims = 0;
  car.traverse((o) => o.name.startsWith("rim") && rims++);
  expect(rims).toBe(4);
  // the bonnet slopes down to the nose: the body's top is lower at the front than at the windscreen's foot (at life
  // size: the nose ahead of z -1.7, the windscreen's foot about z -0.8)
  const body = car.getObjectByName("shell")!.children[0] as THREE.Mesh;
  body.geometry.computeBoundingBox();
  const p = body.geometry.getAttribute("position");
  let noseTop = -Infinity, scuttle = -Infinity;
  for (let k = 0; k < p.count; k++) {
    if (p.getZ(k) < -1.7) noseTop = Math.max(noseTop, p.getY(k));
    if (Math.abs(p.getZ(k) + 0.8) < 0.1) scuttle = Math.max(scuttle, p.getY(k));
  }
  expect(noseTop).toBeLessThan(scuttle - 0.1);
});

test("no gap between the glass and the body: from the side, the glass meets the body's top all along", () => {
  // (looked at from the side, 1 cm at a time up from over the arches: the body, then the glass, then nothing; never a gap
  // between, where the glass stood off the waist)
  const car = buildCarMesh();
  car.updateMatrixWorld(true);
  const shell = ["body", "glass"].map((n) => car.getObjectByName(n) as THREE.Mesh);
  for (const m of shell) (m.material as THREE.Material).side = THREE.DoubleSide;
  const ray = new THREE.Raycaster();
  for (const z of [-0.5, 0, 0.5, 0.9, 1.1]) {
    let seen = "";
    for (let y = 0.65; y < 1.7; y += 0.01) { // (from over the wheel arches, 0.63 m)
      ray.set(new THREE.Vector3(3, y, z), new THREE.Vector3(-1, 0, 0));
      seen += ray.intersectObjects(shell, false).length ? "#" : ".";
    }
    expect(seen, `from the side at z ${z}`).toMatch(/^#+\.*$/);
  }
});

test("each number plate stands proud of the bumper behind it, not in its face (the two fought, flickering as the camera moved)", () => {
  const car = buildCarMesh();
  car.updateMatrixWorld(true);
  const box = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o);
  const [front, rear] = car.getObjectByName("plates")!.children.map(box);
  const bumpers = car.getObjectByName("bumpers")!.children.map(box);
  const ends = { front: Math.min(...bumpers.map((b) => b.min.z)), rear: Math.max(...bumpers.map((b) => b.max.z)) };
  expect(ends.front - front.min.z).toBeGreaterThanOrEqual(0.005);
  expect(rear.max.z - ends.rear).toBeGreaterThanOrEqual(0.005);
  // (and not stood off it: its back face on the bumper's)
  expect(front.max.z).toBeCloseTo(ends.front, 3);
  expect(rear.min.z).toBeCloseTo(ends.rear, 3);
});

test("no two parts of the car have faces in one plane, facing the same way and overlapping (they flicker as the camera moves)", () => {
  // every triangle of every visible part, in the car's own frame: two from different parts in the same plane,
  // facing the same way and overlapping, fight in the depth buffer
  const car = buildCarMesh();
  car.updateMatrixWorld(true);
  type Tri = { part: string; n: THREE.Vector3; d: number; box: THREE.Box3 };
  const tris: Tri[] = [];
  const name = (o: THREE.Object3D) => { const at: string[] = []; for (let p: THREE.Object3D | null = o; p && p !== car; p = p.parent) at.unshift(p.name || p.type); const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()); return `${at.join("/")} ${(o as THREE.Mesh).geometry.type} at ${c.toArray().map((v) => v.toFixed(2)).join(",")}`; };
  car.traverseVisible((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    const p = g.getAttribute("position");
    for (let k = 0; k + 2 < p.count; k += 3) {
      const [a, b, c] = [0, 1, 2].map((i) => new THREE.Vector3().fromBufferAttribute(p, k + i).applyMatrix4(mesh.matrixWorld));
      const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
      if (n.lengthSq() < 1e-12) continue;
      n.normalize();
      tris.push({ part: name(mesh), n, d: n.dot(a), box: new THREE.Box3().setFromPoints([a, b, c]) });
    }
  });
  const TOL = 2e-3; // metres: nearer than this, at the distances a car is seen from, two faces fight
  const fights = new Set<string>();
  for (let i = 0; i < tris.length; i++)
    for (let j = i + 1; j < tris.length; j++) {
      const s = tris[i], t = tris[j];
      if (s.part === t.part || s.n.dot(t.n) < 0.9999 || Math.abs(s.d - t.d) > TOL) continue;
      const o = s.box.clone().expandByScalar(TOL).intersect(t.box.clone().expandByScalar(TOL));
      if (o.isEmpty()) continue;
      const size = o.getSize(new THREE.Vector3());
      // (overlapping in an area, not only touching along an edge)
      const spans = [size.x, size.y, size.z].filter((v) => v > 2 * TOL + 1e-3).length;
      if (spans >= 2) fights.add([s.part, t.part].sort().join(" | "));
    }
  expect([...fights].sort()).toEqual([]);
});

test("a life-size driver sits in the driver's seat: on the cushion, head under the roof, inside the doors, feet on the floor", async () => {
  const { DRIVER_SEAT } = await import("./carMesh");
  const { buildHumanFigure, SEATED_DROP } = await import("../npc/human");
  const car = buildCarMesh();
  const driver = buildHumanFigure(1);
  driver.sit();
  driver.group.position.set(DRIVER_SEAT.x, DRIVER_SEAT.y - SEATED_DROP, DRIVER_SEAT.z);
  car.add(driver.group);
  car.updateMatrixWorld(true);
  const who = new THREE.Box3().setFromObject(driver.group);
  const roof = new THREE.Box3().setFromObject(car.getObjectByName("roof")!);
  const body = new THREE.Box3().setFromObject(car.getObjectByName("body")!);
  const head = new THREE.Box3().setFromObject(driver.group.getObjectByName("head")!);
  expect(head.max.y).toBeLessThan(roof.min.y - 0.03);
  expect(who.min.y).toBeGreaterThan(0.12); // (feet on the floor, not through it)
  expect(who.max.x).toBeLessThan(body.max.x - 0.05);
  expect(who.min.x).toBeGreaterThan(0); // (right-hand drive: on the right)
  expect(DRIVER_SEAT.x).toBeGreaterThan(0.25);
});

test("the car is hollow over its cabin: from above, the body and glass cover nothing of the seats or the driver", () => {
  // (the body was a solid extrusion: its top at the waist, and the glass's foot, lay across the whole cabin, a red
  // panel over the seats and the driver seen through the windows)
  const car = buildCarMesh();
  car.updateMatrixWorld(true);
  const shell = ["body", "glass"].map((n) => car.getObjectByName(n) as THREE.Mesh);
  for (const m of shell) (m.material as THREE.Material).side = THREE.DoubleSide; // (any face, whichever way it faces)
  const ray = new THREE.Raycaster();
  for (const [x, z] of [[DRIVER_SEAT.x, DRIVER_SEAT.z], [-DRIVER_SEAT.x, DRIVER_SEAT.z], [0, 0.98], [0, -0.3]]) {
    ray.set(new THREE.Vector3(x, 1.25, z), new THREE.Vector3(0, -1, 0)); // (from under the roof, down)
    const hits = ray.intersectObjects(shell, false).filter((h) => h.point.y > DRIVER_SEAT.y + 0.05);
    expect(hits.map((h) => `${h.object.name} at ${h.point.y.toFixed(2)}`), `over ${x}, ${z}`).toEqual([]);
  }
});
