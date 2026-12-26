import { expect, test } from "vitest";
import type * as THREE from "three";
import { woodlandWildlife } from "./wildlife";

test("wildlife is bounded, only in woods and leaves when the area unloads", () => {
  const meshes: THREE.InstancedMesh[] = [];
  let woods = false;
  const update = woodlandWildlife(
    (m) => meshes.push(m),
    () => woods,
    () => 0,
  );
  update(0, 0, 1);
  expect(meshes.every((m) => !m.count)).toBe(true);
  woods = true;
  for (let i = 0; i < 100; i++) update(0, 0, 0.05);
  expect(meshes.map((m) => m.count)).toEqual([3, 12, 6, 12]);
  woods = false;
  update(0, 0, 0.02);
  expect(meshes.every((m) => !m.count)).toBe(true);
});
