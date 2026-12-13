import * as THREE from "three";
import { expect, test } from "vitest";
import { WEAPONS } from "./weapons";
import { buildWeaponMesh } from "./weaponMesh";

test("every weapon but bare fists has a model to hold", () => {
  for (const w of WEAPONS) {
    const m = buildWeaponMesh(w.id);
    if (w.id === "fists") expect(m).toBeUndefined();
    else {
      expect(m, w.id).toBeDefined();
      const size = new THREE.Box3().setFromObject(m!).getSize(new THREE.Vector3());
      expect(Math.max(size.x, size.y, size.z), w.id).toBeGreaterThan(0.1);
      expect(Math.max(size.x, size.y, size.z), w.id).toBeLessThan(1.3);
    }
  }
});
