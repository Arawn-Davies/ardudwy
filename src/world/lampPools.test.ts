import * as THREE from "three";
import { expect, test } from "vitest";
import { POOL_LIFT, POOL_REACH, createLampPools } from "./lampPools";

const road = (points: number[]) => ({ id: "1:0", kind: "residential", width: 6, points });

test("after dark, the lamps near you each have a pool of light on the ground beneath them; by day none", () => {
  const added: THREE.Object3D[] = [];
  const pools = createLampPools((o) => added.push(o), () => 2);
  pools.setRoads([road([0, 0, 300, 0])]); // lamps every 35 m along it
  pools.update(0, 0, true);
  const rings = added.filter((o) => o.name === "lamps:pools") as THREE.InstancedMesh[];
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
  const ring = added.find((o) => o.name === "lamps:pools") as THREE.InstancedMesh;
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

test("natively the lamps near you are drawn too, their posts and heads (the heads glowing after dark), by day and by night", () => {
  const added: THREE.Object3D[] = [];
  const pools = createLampPools((o) => added.push(o), () => 2);
  pools.setRoads([road([0, 0, 300, 0])]);
  pools.update(0, 0, false);
  const post = added.find((o) => o.name === "lamps:posts") as THREE.InstancedMesh;
  const head = added.find((o) => o.name === "lamps:heads") as THREE.InstancedMesh;
  expect(post.visible && head.visible, "by day: the posts and heads").toBe(true);
  expect(post.count).toBeGreaterThan(5);
  expect(head.count).toBe(post.count);
  expect((head.material as THREE.MeshStandardMaterial).emissive.getHex()).not.toBe(0);
  const pool = added.find((o) => o.name === "lamps:pools") as THREE.InstancedMesh;
  expect(pool.visible, "no pools by day").toBe(false);
});

test("natively a lamp's head has a glow round it after dark (the web game's glow), none by day", () => {
  const added: THREE.Object3D[] = [];
  const pools = createLampPools((o) => added.push(o), () => 2);
  pools.setRoads([road([0, 0, 300, 0])]);
  pools.update(0, 0, true);
  const glow = added.find((o) => o.name === "lamps:glow") as THREE.InstancedMesh;
  expect(glow.visible).toBe(true);
  expect(glow.count).toBeGreaterThan(5);
  expect((glow.material as THREE.MeshBasicMaterial).transparent).toBe(true);
  pools.update(0, 0, false);
  expect(glow.visible).toBe(false);
});

test("natively, with more lamps near than it can draw, the nearest are drawn (not the first along the roads)", () => {
  const added: THREE.Object3D[] = [];
  const pools = createLampPools((o) => added.push(o), () => 2);
  // roads from far (z -440) to near (z 0): road order would fill the cap before reaching the near ones
  const roads = Array.from({ length: 45 }, (_, k) => ({ ...road([-440, -440 + k * 10, 440, -440 + k * 10]), id: `${k}:0` }));
  pools.setRoads(roads);
  pools.update(0, 0, false);
  const post = added.find((o) => o.name === "lamps:posts") as THREE.InstancedMesh;
  const m = new THREE.Matrix4(), p = new THREE.Vector3();
  let nearest = Infinity;
  for (let i = 0; i < post.count; i++) {
    post.getMatrixAt(i, m);
    p.setFromMatrixPosition(m);
    nearest = Math.min(nearest, Math.hypot(p.x, p.z));
  }
  expect(post.count).toBe(600);
  expect(nearest).toBeLessThan(40);
});
