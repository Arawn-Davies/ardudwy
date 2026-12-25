import * as THREE from "three";
import { expect, test } from "vitest";
import { buildJetpack, showJetpack } from "./jetpack";

test("worn on the back, its jets pointing down, longer the harder it pushes", () => {
  const pack = buildJetpack();
  expect(pack.visible).toBe(false);
  const reach = (lit: number) => {
    showJetpack(pack, true, lit, 0);
    pack.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(pack.getObjectByName("jets")!);
  };
  const hard = reach(1), easy = reach(0.4);
  expect(hard.min.y).toBeLessThan(easy.min.y - 0.1);
  expect(hard.max.y).toBeLessThan(0.15);
  expect(hard.min.z).toBeGreaterThan(0.05); // (behind you)
  showJetpack(pack, true, 0, 0);
  expect(pack.getObjectByName("jets")!.visible).toBe(false);
  showJetpack(pack, false, 1, 0);
  expect(pack.visible).toBe(false);
});
