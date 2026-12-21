import * as THREE from "three";
import { expect, test } from "vitest";
import { nearInstances } from "./nearInstances";

const placed = (xs: number[]) => {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), xs.length);
  xs.forEach((x, i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, 0)));
  return mesh;
};
const xAt = (mesh: THREE.InstancedMesh, i: number) => {
  const m = new THREE.Matrix4();
  mesh.getMatrixAt(i, m);
  return m.elements[12];
};

test("only the placements within range of the viewer are drawn, packed at the front", () => {
  const mesh = placed([5000, 10, 900, -40]);
  const near = nearInstances(mesh);
  expect(near.update(0, 0, 100)).toBe(2);
  expect(mesh.count).toBe(2);
  expect([xAt(mesh, 0), xAt(mesh, 1)]).toEqual([10, -40]);
});

test("moving on brings others in and drops those left behind", () => {
  const mesh = placed([0, 1000]);
  const near = nearInstances(mesh);
  near.update(0, 0, 100);
  expect(near.update(990, 0, 100)).toBe(1);
  expect(xAt(mesh, 0)).toBe(1000);
});

test("its bounds are those drawn, so it is skipped when they're out of view", () => {
  const mesh = placed([5000, 10, -40]);
  nearInstances(mesh).update(0, 0, 100);
  expect(mesh.boundingSphere!.radius).toBeLessThan(40);
});

test("every placement is kept for the native ports' capture, whatever is drawn now", () => {
  const mesh = placed([5000, 10]);
  nearInstances(mesh).update(0, 0, 100);
  expect((mesh.userData.allMatrices as Float32Array).length).toBe(2 * 16);
});

test("coming back, those left behind are drawn where they are again", () => {
  const mesh = placed([0, 1000]);
  const near = nearInstances(mesh);
  near.update(990, 0, 100); // only the far one, in the first place
  expect(near.update(0, 0, 100)).toBe(1);
  expect(xAt(mesh, 0)).toBe(0);
});
