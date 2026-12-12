import * as THREE from "three";
import { expect, test } from "vitest";
import { buildInterior, doorNear, interiorFloor, keepInside, stepOutside, stepInside } from "./interiors";

const RECT = [0, 0, 10, 0, 10, 6, 0, 6];
const L = [0, 0, 20, 0, 20, 10, 10, 10, 10, 20, 0, 20];
const house = { id: 1, base: 5, top: 13, points: RECT, kind: "house", door: [5, 6] as [number, number] };

test("standing well inside, you are not moved", () =>
  expect(keepInside(5, 3, 0.25, RECT)).toEqual({ x: 5, z: 3 }));

test("you are held your own width off an inside wall", () => {
  const p = keepInside(9.9, 3, 0.25, RECT);
  expect(p.x).toBeCloseTo(9.75);
  expect(p.z).toBeCloseTo(3);
});

test("stepping out through a wall puts you back inside", () => {
  const p = keepInside(11, 3, 0.25, RECT);
  expect(p.x).toBeCloseTo(9.75);
});

test("in an L-shaped room the inside corner holds you too", () => {
  const p = keepInside(12, 12, 0.25, L); // outside, in the notch
  const inside = (q: { x: number; z: number }) => (q.x < 20 && q.z < 10 && q.x > 0 && q.z > 0) || (q.x < 10 && q.z < 20 && q.x > 0 && q.z > 0);
  expect(inside(p)).toBe(true);
});

test("a door is found within reach and not beyond", () => {
  expect(doorNear(5, 7, [house])).toBe(house);
  expect(doorNear(5, 9, [house])).toBeUndefined();
  expect(doorNear(5, 7, [{ ...house, door: undefined }])).toBeUndefined();
});

test("going in puts you just inside the door, coming out just outside it", () => {
  const inside = stepInside(house);
  expect(inside.z).toBeLessThan(6);
  expect(inside.z).toBeGreaterThan(4);
  expect(inside.x).toBeCloseTo(5);
  const out = stepOutside(house);
  expect(out.z).toBeGreaterThan(6.5);
  expect(out.x).toBeCloseTo(5);
});

const meshes = (g: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  g.traverse((o) => (o as THREE.Mesh).isMesh && out.push(o as THREE.Mesh));
  return out;
};

test("an interior has a floor the shape of the building and a ceiling under the eaves", () => {
  const room = buildInterior(house);
  room.updateMatrixWorld(true);
  const floor = room.getObjectByName("floor") as THREE.Mesh;
  floor.geometry.computeBoundingBox();
  const fb = floor.geometry.boundingBox!;
  expect([fb.min.x, fb.max.x, fb.min.z, fb.max.z]).toEqual([0, 10, 0, 6]);
  expect(fb.max.y).toBeCloseTo(5.02);
  const ceiling = room.getObjectByName("ceiling") as THREE.Mesh;
  ceiling.geometry.computeBoundingBox();
  expect(ceiling.geometry.boundingBox!.max.y).toBeLessThanOrEqual(5 + 3);
});

test("its walls face into the room", () => {
  const walls = buildInterior(house).getObjectByName("walls") as THREE.Mesh;
  const p = walls.geometry.getAttribute("position");
  const n = walls.geometry.getAttribute("normal");
  for (let i = 0; i < p.count; i++) {
    expect((5 - p.getX(i)) * n.getX(i) + (3 - p.getZ(i)) * n.getZ(i)).toBeGreaterThan(0);
  }
});

test.each([
  ["house", "table"],
  ["retail", "counter"],
  ["pub", "bar"],
  ["chapel", "pew"],
])("a %s is furnished with a %s, all of it inside the walls", (kind, piece) => {
  const room = buildInterior({ ...house, kind, points: [0, 0, 16, 0, 16, 10, 0, 10], door: [8, 10] });
  room.updateMatrixWorld(true);
  expect(room.getObjectByName(piece)).toBeDefined();
  for (const m of meshes(room)) {
    if (!["floor", "ceiling", "walls"].includes(m.name)) {
      const b = new THREE.Box3().setFromObject(m);
      expect(b.min.x).toBeGreaterThanOrEqual(0);
      expect(b.max.x).toBeLessThanOrEqual(16);
      expect(b.min.z).toBeGreaterThanOrEqual(0);
      expect(b.max.z).toBeLessThanOrEqual(10);
    }
  }
});

test("there is a light inside", () => {
  let lights = 0;
  buildInterior(house).traverse((o) => ((o as THREE.Light).isLight ? lights++ : 0));
  expect(lights).toBeGreaterThan(0);
});

test("on sloping ground the floor is level with the highest ground under the building", () => {
  const slope = (x: number) => 5 + x * 0.2; // rises 2 m across the 10 m house
  expect(interiorFloor(house, slope)).toBeCloseTo(7.03);
  expect(interiorFloor(house, () => 1)).toBeCloseTo(5.03); // never below the base
});

test("a room can be built on a raised floor, with the ceiling above it", () => {
  const room = buildInterior(house, 7.03);
  const floor = room.getObjectByName("floor") as THREE.Mesh;
  floor.geometry.computeBoundingBox();
  expect(floor.geometry.boundingBox!.max.y).toBeCloseTo(7.03);
  const ceiling = room.getObjectByName("ceiling") as THREE.Mesh;
  ceiling.geometry.computeBoundingBox();
  expect(ceiling.geometry.boundingBox!.max.y).toBeGreaterThan(7.03 + 2.1);
});

test("the inner walls stand a little in from the outer ones, so the two never flicker", () => {
  const walls = buildInterior(house).getObjectByName("walls") as THREE.Mesh;
  walls.geometry.computeBoundingBox();
  const b = walls.geometry.boundingBox!;
  expect(b.min.x).toBeCloseTo(0.15);
  expect(b.max.x).toBeCloseTo(9.85);
  expect(b.min.z).toBeCloseTo(0.15);
  expect(b.max.z).toBeCloseTo(5.85);
});
