import * as THREE from "three";
import { expect, test } from "vitest";
import { buildWalkGraph } from "../npc/pedestrians";
import { createLoot } from "./loot";

const graph = buildWalkGraph([{ id: "1:0", kind: "footway", width: 1, points: [0, 0, 0, -2000] }]);

test("only what's near you is drawn; what's far off is hidden, and shown again as you come near", () => {
  const loot = createLoot(graph, () => 0);
  const [packets] = loot.meshes as THREE.InstancedMesh[];
  const m = new THREE.Matrix4();
  const shown = (i: number) => (packets.getMatrixAt(i, m), m.determinant() !== 0);
  const near = loot.pickups.findIndex((p) => Math.abs(p.z) < 100);
  const far = loot.pickups.findIndex((p) => p.z < -1500);
  expect(near).toBeGreaterThanOrEqual(0);
  expect(far).toBeGreaterThanOrEqual(0);
  loot.draw(0, { x: 0, z: 0 });
  expect(shown(near)).toBe(true);
  expect(shown(far)).toBe(false);
  loot.draw(16, { x: 0, z: -1800 });
  expect(shown(far)).toBe(true);
  expect(shown(near)).toBe(false);
});
