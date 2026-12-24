/**
 * The street lamps' pools of light on the ground after dark, for the native ports (the web game lays a
 * textured, additively blended grid under every lamp, main.ts): rings of warm, see-through, unlit light, the
 * faintest outermost, under the lamps within reach of you (re-picked as you go: every lamp in a county, each
 * frame, would cost the script more than they're worth).
 */
import { finish, type Job } from "../shared/slices";
import * as THREE from "three";
import type { Road } from "./roads";
import { streetLightsJob } from "./sky";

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
    mesh.userData.still = true;
    add(mesh);
    return mesh;
  });
  // the lamps themselves, posts and heads (the web game's, main.ts placeLamps): the heads lit after dark
  const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.09, 6, 6).translate(0, 3, 0), new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.7 }), CAPACITY);
  post.name = "lamps:posts";
  const head = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.5, 0.15, 0.25).translate(0, 6, 0),
    new THREE.MeshStandardMaterial({ color: 0x777064, emissive: 0xffc070 }), // (emissive: the ports light it after dark)
    CAPACITY,
  );
  head.name = "lamps:heads";
  // and round each head after dark, a glow (the web game's glow points): warm, see-through, unlit
  const glow = new THREE.InstancedMesh(new THREE.SphereGeometry(0.7, 10, 8).translate(0, 5.95, 0), new THREE.MeshBasicMaterial({ color: 0xffc98a, transparent: true, opacity: 0.45, depthWrite: false }), CAPACITY);
  glow.name = "lamps:glow";
  glow.visible = false;
  for (const m of [post, head, glow]) {
    m.count = 0;
    m.frustumCulled = false;
    m.userData.cullRadius = 1e9;
    m.userData.still = true; // (the ports send their copies again only when placed again: port.ts moversFrame)
    add(m);
  }
  let lamps: { x: number; z: number }[] = [];
  let at = { x: Infinity, z: Infinity };
  const m = new THREE.Matrix4();
  return {
    /** The roads held (a sector come or gone): the lamps along them. */
    setRoads(roads: Road[]) {
      finish(this.setRoadsJob(roads));
    },
    /** setRoads a few roads at a time (slices.ts): the old lamps stand until the new are all placed. */
    *setRoadsJob(roads: Road[]): Job {
      lamps = yield* streetLightsJob(roads);
      at = { x: Infinity, z: Infinity };
    },
    /** Each frame: shown after dark (`on`), round (x, z). */
    update(x: number, z: number, on: boolean) {
      for (const r of rings) r.visible = on;
      glow.visible = on;
      if (Math.hypot(x - at.x, z - at.z) < REPICK) return;
      at = { x, z };
      let n = 0;
      // the ones in reach, nearest first (more than it can draw, in a dense town: the far ones go)
      const near = lamps.filter((l) => Math.hypot(l.x - x, l.z - z) <= POOL_REACH);
      if (near.length > CAPACITY) near.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
      for (const l of near) {
        if (n >= CAPACITY) break;
        // (over the natively draped road and ground, which stand a little above the ground's own height)
        const y = ground(l.x, l.z);
        m.makeTranslation(l.x, y + POOL_LIFT, l.z);
        for (const r of rings) r.setMatrixAt(n, m);
        m.makeTranslation(l.x, y, l.z);
        post.setMatrixAt(n, m);
        head.setMatrixAt(n, m);
        glow.setMatrixAt(n, m);
        n++;
      }
      for (const r of [...rings, post, head, glow]) {
        r.count = n;
        r.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
