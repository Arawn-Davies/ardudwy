import * as THREE from "three";
import { expect, test } from "vitest";
import { TRACK, WHEELBASE } from "./car";
import { DRIVER_SEAT, buildCarMesh, carBodyGeometry } from "./carMesh";

/** Every triangle of a geometry, its corners. */
function triangles(g: THREE.BufferGeometry, m = new THREE.Matrix4()): THREE.Vector3[][] {
  const p = g.getAttribute("position"), idx = g.getIndex();
  const n = idx ? idx.count : p.count;
  const out: THREE.Vector3[][] = [];
  for (let k = 0; k + 2 < n; k += 3) out.push([0, 1, 2].map((i) => new THREE.Vector3().fromBufferAttribute(p, idx ? idx.getX(k + i) : k + i).applyMatrix4(m)));
  return out;
}
/** Whether the segment from a to b passes through any of the triangles. */
function blocked(tris: THREE.Vector3[][], a: THREE.Vector3, b: THREE.Vector3): boolean {
  const ray = new THREE.Ray(a, b.clone().sub(a).normalize()), hit = new THREE.Vector3(), far = a.distanceTo(b);
  return tris.some(([p, q, r]) => ray.intersectTriangle(p, q, r, false, hit) !== null && a.distanceTo(hit) < far);
}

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
  const body = new THREE.Box3().setFromObject(car.getObjectByName("body")!).getSize(new THREE.Vector3());
  expect(body.x).toBeCloseTo(1.67, 2);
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
  const body = car.getObjectByName("body") as THREE.Mesh;
  const p = body.geometry.getAttribute("position");
  let noseTop = -Infinity, scuttle = -Infinity;
  for (let k = 0; k < p.count; k++) {
    if (p.getZ(k) < -1.7) noseTop = Math.max(noseTop, p.getY(k));
    if (Math.abs(p.getZ(k) + 0.8) < 0.1) scuttle = Math.max(scuttle, p.getY(k));
  }
  expect(noseTop).toBeLessThan(scuttle - 0.1);
});

test("its rims are spoked, not flat discs: along the axle, some lines through a rim hit a spoke and some pass between", () => {
  const car = buildCarMesh();
  car.updateMatrixWorld(true);
  const rim = car.getObjectByName("rim:right:front") as THREE.Mesh;
  const tris = triangles(rim.geometry, rim.matrixWorld);
  const c = rim.getWorldPosition(new THREE.Vector3());
  let hits = 0;
  const N = 40;
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2;
    const at = c.clone().add(new THREE.Vector3(0, Math.cos(a) * 0.12, Math.sin(a) * 0.12));
    if (blocked(tris, at.clone().setX(c.x + 0.5), at.clone().setX(c.x - 0.02))) hits++;
  }
  expect(hits).toBeGreaterThan(N * 0.15);
  expect(hits).toBeLessThan(N * 0.7);
});

test("the body and the glass are each one geometry, the whole car under 15,000 triangles", () => {
  const car = buildCarMesh();
  expect((car.getObjectByName("body") as THREE.Mesh).geometry).toBeInstanceOf(THREE.BufferGeometry);
  let n = 0;
  car.traverseVisible((o) => {
    const g = (o as THREE.Mesh).geometry;
    if ((o as THREE.Mesh).isMesh) n += (g.index ? g.index.count : g.getAttribute("position").count) / 3;
  });
  expect(n).toBeLessThan(15000);
});

test("no gap between the glass and the body: a line in from the side at the beltline meets one or the other", () => {
  const car = buildCarMesh();
  const glass = triangles((car.getObjectByName("glass") as THREE.Mesh).geometry);
  const body = triangles((car.getObjectByName("body") as THREE.Mesh).geometry);
  const all = [...glass, ...body];
  for (const z of [-0.6, -0.3, 0, 0.3, 0.5, 0.9, 1.1, 1.4])
    for (let dy = -0.04; dy <= 0.1; dy += 0.01) {
      const y = 0.95 + 0.06 * Math.min(1, Math.max(0, (z + 0.8) / 2.4)) + dy;
      for (const s of [1, -1]) expect(blocked(all, new THREE.Vector3(s * 2, y, z), new THREE.Vector3(s * 0.5, y, z)), `at z ${z}, y ${y.toFixed(2)}`).toBe(true);
    }
});

test("the body is hollow over the cabin: from outside, through the glass, the driver's head and the seats' tops are in view", async () => {
  const { DRIVER_SEAT } = await import("./carMesh");
  const car = buildCarMesh();
  car.updateMatrixWorld(true);
  const body = triangles((car.getObjectByName("body") as THREE.Mesh).geometry);
  // none of the body lies across the cabin, over the seats' cushions and under the roof
  const cabin = new THREE.Box3(new THREE.Vector3(-0.5, 0.5, -0.4), new THREE.Vector3(0.5, 1.36, 1.2));
  expect(body.filter((t) => new THREE.Box3().setFromPoints(t).intersectsBox(cabin)).length).toBe(0);
  const head = new THREE.Vector3(DRIVER_SEAT.x, DRIVER_SEAT.y + 0.75, DRIVER_SEAT.z);
  const seats = new THREE.Box3().setFromObject(car.getObjectByName("seats")!);
  const backTop = new THREE.Vector3(DRIVER_SEAT.x, seats.max.y - 0.25, DRIVER_SEAT.z + 0.3);
  for (const to of [head, backTop])
    for (const from of [
      new THREE.Vector3(3, 1.3, to.z), // through the side glass
      new THREE.Vector3(-3, 1.4, to.z), // across the car, through both doors' glass
      new THREE.Vector3(to.x, 2.2, -3.5), // through the windscreen
    ])
      expect(blocked(body, from, to), `${from.toArray()} to ${to.toArray().map((v) => v.toFixed(2))}`).toBe(false);
});

test("inside: seats with headrests, a bench, door cards, a dashboard, a steering wheel before the driver, pedals", async () => {
  const { DRIVER_SEAT } = await import("./carMesh");
  const car = buildCarMesh();
  car.updateMatrixWorld(true);
  for (const name of ["cabin", "headlining", "seats", "dashboard", "steering", "pedals"]) expect(car.getObjectByName(name), name).toBeDefined();
  const wheel = new THREE.Box3().setFromObject(car.getObjectByName("steering")!).getCenter(new THREE.Vector3());
  expect(wheel.x).toBeCloseTo(DRIVER_SEAT.x, 1);
  expect(wheel.z).toBeLessThan(DRIVER_SEAT.z - 0.4);
  // (fabric and plastic greys, not the paint)
  const m = (car.getObjectByName("seats") as THREE.Mesh).material as THREE.MeshStandardMaterial;
  expect(m.vertexColors).toBe(true);
});

test("each number plate stands proud of the bumper behind it, not in its face (the two fought, flickering as the camera moved)", () => {
  const car = buildCarMesh();
  car.updateMatrixWorld(true);
  const box = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o);
  const [front, rear] = car.getObjectByName("plates")!.children.map(box);
  const bumpers = car.getObjectByName("bumpers")!.children.map(box);
  const ends = { front: Math.min(...bumpers.map((b) => b.min.z)), rear: Math.max(...bumpers.map((b) => b.max.z)) };
  expect(ends.front - front.min.z).toBeGreaterThanOrEqual(0.01);
  expect(rear.max.z - ends.rear).toBeGreaterThanOrEqual(0.01);
  // (and not stood off it: its back face on the bumper's)
  expect(front.max.z).toBeCloseTo(ends.front, 3);
  expect(rear.min.z).toBeCloseTo(ends.rear, 3);
});

test("no two parts of the car have faces in one plane, facing the same way and overlapping (they flicker as the camera moves)", () => {
  // every triangle of every visible part, in the car's own frame: two from different parts in the same plane,
  // facing the same way and overlapping, fight in the depth buffer
  const car = buildCarMesh();
  car.updateMatrixWorld(true);
  type Tri = { part: string; n: THREE.Vector3; d: number; box: THREE.Box3; c: THREE.Vector3 };
  const tris: Tri[] = [];
  const name = (o: THREE.Object3D) => { const at: string[] = []; for (let p: THREE.Object3D | null = o; p && p !== car; p = p.parent) at.unshift(p.name || p.type); const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()); return `${at.join("/")} ${(o as THREE.Mesh).geometry.type} at ${c.toArray().map((v) => v.toFixed(2)).join(",")}`; };
  car.traverseVisible((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const part = name(mesh);
    for (const [a, b, c] of triangles(mesh.geometry, mesh.matrixWorld)) {
      const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
      if (n.lengthSq() < 1e-12) continue;
      n.normalize();
      tris.push({ part, n, d: n.dot(a), box: new THREE.Box3().setFromPoints([a, b, c]), c: a.clone().add(b).add(c).divideScalar(3) });
    }
  });
  const TOL = 2e-3; // metres: nearer than this, at the distances a car is seen from, two faces fight
  const fights = new Set<string>();
  // (sorted by their planes' distance from the origin: two in one plane are near each other in it, within TOL and
  // what the planes' few hundredths of a radian between them make of the car's couple of metres from the origin)
  tris.sort((s, t) => s.d - t.d);
  for (let i = 0; i < tris.length; i++)
    for (let j = i + 1; j < tris.length && tris[j].d - tris[i].d <= TOL + 0.05; j++) {
      const s = tris[i], t = tris[j];
      if (s.part === t.part || s.n.dot(t.n) < 0.9999) continue;
      // (each in the other's plane, where they are)
      if (Math.abs(s.n.dot(t.c) - s.d) > TOL || Math.abs(t.n.dot(s.c) - t.d) > TOL) continue;
      const o = s.box.clone().expandByScalar(TOL).intersect(t.box.clone().expandByScalar(TOL));
      if (o.isEmpty()) continue;
      const size = o.getSize(new THREE.Vector3());
      // (overlapping in an area, not only touching along an edge)
      const spans = [size.x, size.y, size.z].filter((v) => v > 2 * TOL + 1e-3).length;
      if (spans >= 2) fights.add([s.part, t.part].sort().join(" | "));
    }
  expect([...fights].sort()).toEqual([]);
});

test("a life-size driver sits in the driver's seat: on the cushion, head under the headlining, inside the doors, feet on the floor", async () => {
  const { DRIVER_SEAT } = await import("./carMesh");
  const { crossings } = await import("../shared/geometryChecks");
  const { buildHumanFigure, SEATED_DROP } = await import("../npc/human");
  const car = buildCarMesh();
  const driver = buildHumanFigure(1);
  driver.sit();
  driver.group.position.set(DRIVER_SEAT.x, DRIVER_SEAT.y - SEATED_DROP, DRIVER_SEAT.z);
  car.add(driver.group);
  car.updateMatrixWorld(true);
  const who = new THREE.Box3().setFromObject(driver.group);
  const body = new THREE.Box3().setFromObject(car.getObjectByName("body")!);
  const head = new THREE.Box3().setFromObject(driver.group.getObjectByName("head")!);
  const lining = (car.getObjectByName("headlining") as THREE.Mesh).geometry;
  for (const x of [head.min.x, head.max.x])
    for (const z of [head.min.z, head.max.z]) {
      const over = crossings(lining, x, z);
      expect(over.length, `the headlining over ${x.toFixed(2)}, ${z.toFixed(2)}`).toBeGreaterThan(0);
      expect(head.max.y).toBeLessThan(over[0] - 0.03);
    }
  expect(who.min.y).toBeGreaterThan(0.12); // (feet on the floor, not through it)
  expect(who.max.x).toBeLessThan(body.max.x - 0.05);
  expect(who.min.x).toBeGreaterThan(0); // (right-hand drive: on the right)
  expect(DRIVER_SEAT.x).toBeGreaterThan(0.25);
});

test("the traffic's body geometry is the player's, built afresh each time (they scale their own copy)", () => {
  const a = carBodyGeometry(), b = carBodyGeometry();
  expect(a).not.toBe(b);
  expect(a.getAttribute("position").count).toBe(b.getAttribute("position").count);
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

test("both front wheels steer, all rims roll and reversing unwinds them", async () => {
  const { turnCarWheels } = await import("./carMesh");
  const car = buildCarMesh();
  turnCarWheels(car, 0.29, 0.25);
  for (const side of ["left", "right"]) {
    const front = car.getObjectByName("rim:" + side + ":front")!;
    const rear = car.getObjectByName("rim:" + side + ":rear")!;
    expect(front.rotation.y - rear.rotation.y).toBeCloseTo(0.25);
    expect(front.rotation.x).toBeCloseTo(side === "right" ? -1 : 1);
    expect(rear.rotation.x).toBe(front.rotation.x);
  }
  turnCarWheels(car, -0.29, 0);
  expect(car.getObjectByName("rim:right:front")!.rotation.x).toBeCloseTo(0);
});
