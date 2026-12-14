import * as THREE from "three";
import { expect, test } from "vitest";
import { setWrecked, charredHeld, releaseWreck } from "./wreck";

const vehicle = () => {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0xb0222a });
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), paint);
    m.position.set(i, 0, 0);
    g.add(m);
  }
  return { g, paint };
};

test("a wreck is burnt black and knocked out of shape; its paint elsewhere is untouched", () => {
  const { g, paint } = vehicle();
  setWrecked(g, true, { seed: 3, crumple: 0.5 });
  const meshes = g.children as THREE.Mesh[];
  for (const m of meshes) {
    const c = (m.material as THREE.MeshStandardMaterial).color;
    expect(c.r + c.g + c.b).toBeLessThan(0.15); // charred
  }
  expect(paint.color.getHex()).toBe(0xb0222a); // the shared paint isn't changed
  expect(meshes.some((m, i) => m.position.distanceTo(new THREE.Vector3(i, 0, 0)) > 0.05)).toBe(true); // bent about
});

test("undoing it puts everything back exactly", () => {
  const { g, paint } = vehicle();
  setWrecked(g, true, { seed: 3, crumple: 0.5 });
  setWrecked(g, false);
  (g.children as THREE.Mesh[]).forEach((m, i) => {
    expect(m.material).toBe(paint);
    expect(m.position.toArray()).toEqual([i, 0, 0]);
    expect(m.rotation.toArray().slice(0, 3)).toEqual([0, 0, 0]);
  });
});

test("wrecking twice doesn't crumple it twice", () => {
  const { g } = vehicle();
  setWrecked(g, true, { seed: 3, crumple: 0.5 });
  const once = g.children.map((c) => c.position.toArray());
  setWrecked(g, true, { seed: 9, crumple: 0.5 });
  expect(g.children.map((c) => c.position.toArray())).toEqual(once);
});

test("parts named to be thrown off land well away from the body", () => {
  const { g } = vehicle();
  g.children[3].name = "wing";
  setWrecked(g, true, { seed: 3, crumple: 0.2, throwOff: ["wing"] });
  expect(g.children[3].position.distanceTo(new THREE.Vector3(3, 0, 0))).toBeGreaterThan(1.5);
});

test("releasing a wreck gives each part its own material back and frees the charred copies", () => {
  const before = charredHeld();
  const own = new THREE.MeshStandardMaterial({ color: 0xff0000 });
  const part = new THREE.Mesh(new THREE.BoxGeometry(), own);
  const root = new THREE.Group();
  root.add(part);
  setWrecked(root, true);
  expect(part.material).not.toBe(own);
  expect(charredHeld()).toBe(before + 1);
  let freed = false;
  (part.material as THREE.Material).addEventListener("dispose", () => (freed = true));
  releaseWreck(root);
  expect(part.material).toBe(own);
  expect(freed).toBe(true);
  expect(charredHeld()).toBe(before);
});
