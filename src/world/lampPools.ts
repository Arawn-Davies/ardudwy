/**
 * The street lamps after dark, for the native ports: a pool of light on the ground and a glow round the head, as the
 * web game's (main.ts, a textured grid and points), for the lamps within reach of you (re-picked as you go: every
 * lamp in a county, each frame, would cost the script more than they're worth).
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
/** How far out (metres) a pool reaches, and a glow. */
const POOL_RADIUS = 8, GLOW_RADIUS = 1.2;
/** The native renderer's patterns for them (closeDetail.ts's numbers, on). A pool isn't drawn itself: where each stands
 * goes in the renderer's map of the lamps round you, and the ground there is lit by it (render.cpp setLamps), so it lies
 * on a steep street as on a flat one. A glow fades by how squarely its ball faces you. */
export const LAMPLIGHT = { pool: 10, glow: 11 };
/** How bright it is `r` of the way out: the web game's gradient (main.ts poolTex). */
export const LAMPLIGHT_GLSL = `
float lampLight(float r) {
  return r < 0.35 ? mix(1.0, 0.55, r / 0.35) : 0.55 * max(0.0, 1.0 - (r - 0.35) / 0.65);
}
`;

/** Copies of a light that adds to what's behind it and fades from its middle out (`kind`: LAMPLIGHT's). */
export function lightMesh(name: string, shape: THREE.BufferGeometry, colour: number, opacity: number, kind: number, capacity: number) {
  const mesh = new THREE.InstancedMesh(shape, new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }), capacity);
  (mesh.material as THREE.Material).userData.detailKind = kind;
  mesh.name = name;
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.userData.cullRadius = 1e9; // (the port's movers: never left out as a whole; each copy is near you)
  mesh.userData.still = true; // (its copies sent again only when placed again: port.ts moversFrame)
  return mesh;
}

export function createLampPools(add: (o: THREE.Object3D) => void, ground: (x: number, z: number) => number, damage?: ReturnType<typeof import("./breakables").streetDamage>) {
  let revision = 0;
  const pool = lightMesh("lamps:pools", new THREE.CircleGeometry(POOL_RADIUS, 8).rotateX(-Math.PI / 2), 0xffc070, 0.45, LAMPLIGHT.pool, CAPACITY);
  const glow = lightMesh("lamps:glow", new THREE.SphereGeometry(GLOW_RADIUS, 16, 12).translate(0, 5.85, 0), 0xffc070, 0.95, LAMPLIGHT.glow, CAPACITY);
  // the lamps themselves, posts and heads (the web game's, main.ts placeLamps): the heads lit after dark
  const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.09, 6, 6).translate(0, 3, 0), new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.7 }), CAPACITY);
  post.name = "lamps:posts";
  const head = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.5, 0.15, 0.25).translate(0, 6, 0),
    new THREE.MeshStandardMaterial({ color: 0x777064, emissive: 0xffc070 }), // (emissive: the ports light it after dark)
    CAPACITY,
  );
  head.name = "lamps:heads";
  for (const m of [pool, post, head, glow]) {
    m.count = 0;
    m.frustumCulled = false;
    m.userData.cullRadius = 1e9; // (the port's movers: never left out as a whole; each copy is near you)
    m.userData.still = true; // (the ports send their copies again only when placed again: port.ts moversFrame)
    add(m);
  }
  let lamps: { x: number; z: number }[] = [];
  let at = { x: Infinity, z: Infinity };
  let placing: Job | undefined;
  /** The lamps in reach of (x, z) placed, a few at a time: the ones before stand till all of these are ready. */
  function* placeJob(x: number, z: number): Job {
    // nearest first (more than it can draw, in a dense town: the far ones go)
    const near = lamps.filter((l) => Math.hypot(l.x - x, l.z - z) <= POOL_REACH && !damage?.brokenLamp(l));
    if (near.length > CAPACITY) near.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).length = CAPACITY;
    const stands = new Float32Array(near.length * 16), m = new THREE.Matrix4();
    for (const [n, l] of near.entries()) {
      if (n % 24 === 23) yield;
      m.makeTranslation(l.x, ground(l.x, l.z), l.z).toArray(stands, n * 16);
    }
    for (const mesh of [pool, post, head, glow]) {
      mesh.count = near.length;
      (mesh.instanceMatrix.array as Float32Array).set(stands);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return {
    /** The roads held (a sector come or gone): the lamps along them. */
    setRoads(roads: Road[]) {
      finish(this.setRoadsJob(roads));
    },
    /** setRoads a few roads at a time (slices.ts): the old lamps stand until the new are all placed. */
    *setRoadsJob(roads: Road[]): Job {
      lamps = yield* streetLightsJob(roads);
      damage?.setLamps(lamps);
      at = { x: Infinity, z: Infinity };
    },
    /** Each frame: shown after dark (`on`), round (x, z). */
    update(x: number, z: number, on: boolean) {
      if (damage && revision !== damage.revision) {
        revision = damage.revision;
        at.x = Infinity;
      }
      pool.visible = glow.visible = on;
      const gone = Math.hypot(x - at.x, z - at.z);
      if (gone >= REPICK && !(placing && gone < POOL_REACH)) {
        at = { x, z };
        placing = placeJob(x, z);
        if (!(gone < POOL_REACH)) finish(placing), (placing = undefined);
      }
      if (placing?.next().done) placing = undefined;
    },
  };
}
