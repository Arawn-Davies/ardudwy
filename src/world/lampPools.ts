/**
 * The street lamps' pools of light on the ground after dark, for the native ports (the web game lays a
 * textured, additively blended grid under every lamp, main.ts): rings of warm, see-through, unlit light, the
 * faintest outermost, under the lamps within reach of you (re-picked as you go: every lamp in a county, each
 * frame, would cost the script more than they're worth).
 */
import * as THREE from "three";
import type { Road } from "./roads";
import { placeStreetLights } from "./sky";

/** Lamps further than this (metres) have no pool drawn. */
export const POOL_REACH = 450;
/** Moved this far (metres) since the lamps were picked, they're picked again. */
const REPICK = 150;
const CAPACITY = 600;
/** How far over the ground (metres) a pool is laid. */
export const POOL_LIFT = 0.45;
/** Each ring: its radius (metres) and its opacity. */
const RINGS: [number, number][] = [[3, 0.32], [5.5, 0.18], [8, 0.09]];

export function createLampPools(add: (o: THREE.Object3D) => void, ground: (x: number, z: number) => number) {
  const rings = RINGS.map(([r, a]) => {
    const mesh = new THREE.InstancedMesh(
      new THREE.CircleGeometry(r, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: a, depthWrite: false }),
      CAPACITY,
    );
    mesh.name = "lamps:pools";
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.userData.cullRadius = 1e9; // (the port's movers: never left out as a whole; each copy is near you)
    add(mesh);
    return mesh;
  });
  let lamps: { x: number; z: number }[] = [];
  let at = { x: Infinity, z: Infinity };
  const m = new THREE.Matrix4();
  return {
    /** The roads held (a sector come or gone): the lamps along them. */
    setRoads(roads: Road[]) {
      lamps = placeStreetLights(roads);
      at = { x: Infinity, z: Infinity };
    },
    /** Each frame: shown after dark (`on`), round (x, z). */
    update(x: number, z: number, on: boolean) {
      for (const r of rings) r.visible = on;
      if (!on || Math.hypot(x - at.x, z - at.z) < REPICK) return;
      at = { x, z };
      let n = 0;
      for (const l of lamps) {
        if (n >= CAPACITY) break;
        if (Math.hypot(l.x - x, l.z - z) > POOL_REACH) continue;
        // (over the natively draped road and ground, which stand a little above the ground's own height)
        m.makeTranslation(l.x, ground(l.x, l.z) + POOL_LIFT, l.z);
        for (const r of rings) r.setMatrixAt(n, m);
        n++;
      }
      for (const r of rings) {
        r.count = n;
        r.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
