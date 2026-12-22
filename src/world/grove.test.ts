import * as THREE from "three";
import { expect, test } from "vitest";
import { grove } from "./grove";

test("ERYRI's near trees: one tree for each point given, on the ground there", () => {
  const points = new Float32Array([0, 0, 0, 20, 0, 10]);
  const g = grove(points, () => 7, "tree", 3);
  g.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(g);
  expect(box.min.y).toBeGreaterThanOrEqual(6.5);
  expect(box.max.x).toBeGreaterThan(18);
  expect(box.max.y).toBeGreaterThan(10); // (trees, not shrubs)
});
