import * as THREE from "three";
import { expect, test } from "vitest";
import { createFloodlights } from "./floodlights";

// a castle 40 m square with an open courtyard in it, its middle at (100, 200)
const wall = (x: number, z: number) => {
  const d = Math.max(Math.abs(x - 100), Math.abs(z - 200));
  return d <= 20 && d >= 15;
};
const box = { x0: 80, z0: 180, x1: 120, z1: 220 };

test("a castle's floodlights stand just outside its outer wall, all round, on the ground, lit after dark", () => {
  const added: THREE.Object3D[] = [];
  const lights = createFloodlights((o) => added.push(o), (x) => x / 100, wall);
  lights.round(box);
  lights.update(90, 150, true);
  const mesh = added[0] as THREE.InstancedMesh, m = new THREE.Matrix4();
  expect(mesh.visible).toBe(true);
  expect(mesh.count).toBe(20);
  for (let k = 0; k < mesh.count; k++) {
    mesh.getMatrixAt(k, m);
    const x = m.elements[12], z = m.elements[14], out = Math.max(Math.abs(x - 100), Math.abs(z - 200));
    expect(wall(x, z)).toBe(false);
    expect(out).toBeGreaterThan(20); // (never in the courtyard)
    expect(out).toBeLessThan(22);
    expect(m.elements[13]).toBeCloseTo(x / 100 + 1);
  }
  lights.update(90, 150, false);
  expect(mesh.visible).toBe(false);
});

test("a castle whose walls aren't loaded yet gets its floodlights when they are", () => {
  const added: THREE.Object3D[] = [];
  let loaded = false;
  const lights = createFloodlights((o) => added.push(o), () => 0, (x, z) => loaded && wall(x, z));
  lights.round(box);
  lights.round(box); // (said again: the same castle)
  for (let i = 0; i < 200; i++) lights.update(90, 150, true);
  expect((added[0] as THREE.InstancedMesh).count).toBe(0);
  loaded = true;
  for (let i = 0; i < 200; i++) lights.update(90, 150, true);
  expect((added[0] as THREE.InstancedMesh).count).toBe(20);
});
