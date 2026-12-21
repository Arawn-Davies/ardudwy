import * as THREE from "three";
import { expect, test } from "vitest";
import { POOL_LIFT, POOL_REACH, createLampPools } from "./lampPools";

const road = (points: number[]) => ({ id: "1:0", kind: "residential", width: 6, points });

test("after dark, the lamps near you each have a pool of light on the ground beneath them; by day none", () => {
  const added: THREE.Object3D[] = [];
  const pools = createLampPools((o) => added.push(o), () => 2);
  pools.setRoads([road([0, 0, 300, 0])]); // lamps every 35 m along it
  pools.update(0, 0, true);
  const rings = added as THREE.InstancedMesh[];
  expect(rings.length, "rings of light, faintest outermost").toBeGreaterThan(1);
  expect(rings.every((r) => r.visible)).toBe(true);
  expect(rings[0].count).toBeGreaterThan(5);
  const m = new THREE.Matrix4();
  rings[0].getMatrixAt(0, m);
  expect(m.elements[13], "just over the ground (2 m here)").toBeCloseTo(2 + POOL_LIFT);
  const alphas = rings.map((r) => (r.material as THREE.MeshBasicMaterial).opacity);
  expect([...alphas].sort((a, b) => b - a)).toEqual(alphas);
  pools.update(0, 0, false);
  expect(rings.every((r) => !r.visible), "by day: none").toBe(true);
});

test("only the lamps within reach are pooled (the rest of the county's would cost every frame)", () => {
  const added: THREE.Object3D[] = [];
  const pools = createLampPools((o) => added.push(o), () => 0);
  pools.setRoads([road([0, 0, 300, 0]), { ...road([5000, 0, 5300, 0]), id: "2:0" }]);
  pools.update(0, 0, true);
  const ring = added[0] as THREE.InstancedMesh;
  const near = ring.count;
  const m = new THREE.Matrix4();
  for (let k = 0; k < ring.count; k++) {
    ring.getMatrixAt(k, m);
    expect(Math.hypot(m.elements[12], m.elements[14])).toBeLessThanOrEqual(POOL_REACH);
  }
  pools.update(5100, 0, true); // gone east: those lamps now
  expect(ring.count).toBe(near);
  ring.getMatrixAt(0, m);
  expect(m.elements[12]).toBeGreaterThan(4900);
});
