import * as THREE from "three";
import { expect, test } from "vitest";
import { buildClockTower } from "./clockTower";

test("Leicester's Clock Tower: a stone tower about 21 m to its tip, four clock faces near the top, a spire", () => {
  const t = buildClockTower();
  const box = new THREE.Box3().setFromObject(t);
  expect(box.max.y).toBeGreaterThan(19);
  expect(box.max.y).toBeLessThan(24);
  expect(box.min.y).toBeCloseTo(0, 1);
  expect(Math.max(box.max.x - box.min.x, box.max.z - box.min.z)).toBeLessThan(7); // (a slim tower on its island)
  const faces = t.children.filter((c) => c.name === "clockTower:face");
  expect(faces).toHaveLength(4);
  for (const f of faces) expect(f.position.y).toBeGreaterThan(10);
  expect(t.getObjectByName("clockTower:spire")).toBeDefined();
});
