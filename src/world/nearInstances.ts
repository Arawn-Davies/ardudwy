import type * as THREE from "three";

/** Metres the viewer moves before who's in range is looked at again. */
const STEP = 25;

/**
 * An instanced mesh placed all over the map (the clutter by the houses) but drawn only within range of the
 * viewer: every placement is kept, and those in range are packed at the front of the mesh, its count cut to
 * them. Drawn whole, its bounds were the whole map, so it was never skipped: every bin and tyre stack
 * on the map went to the graphics card twice a frame (the view and the sun's shadows), most of them
 * kilometres off and smaller than a pixel.
 */
export function nearInstances(mesh: THREE.InstancedMesh) {
  const total = mesh.count;
  const all = new Float32Array((mesh.instanceMatrix.array as Float32Array).subarray(0, total * 16));
  // (the native ports' capture takes every placement: they choose what to draw themselves)
  mesh.userData.allMatrices = all;
  let lastX = NaN;
  let lastZ = NaN;
  let lastRange = NaN;
  let drawn = total;
  return {
    /** Draw those within `range` metres of (x, z). Returns how many are drawn. */
    update(x: number, z: number, range: number): number {
      if (range === lastRange && Math.hypot(x - lastX, z - lastZ) < STEP) return drawn;
      lastX = x;
      lastZ = z;
      lastRange = range;
      const out = mesh.instanceMatrix.array as Float32Array;
      // (a margin of the step, so nothing in range is missed between looks)
      const reach = (range + STEP) ** 2;
      drawn = 0;
      for (let i = 0; i < total; i++) {
        const dx = all[i * 16 + 12] - x;
        const dz = all[i * 16 + 14] - z;
        if (dx * dx + dz * dz > reach) continue;
        out.set(all.subarray(i * 16, i * 16 + 16), drawn * 16);
        drawn++;
      }
      mesh.count = drawn;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      return drawn;
    },
  };
}
