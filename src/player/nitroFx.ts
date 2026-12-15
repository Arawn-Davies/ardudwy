// What you see while nitrous burns (car.ts burnNitrous), the same in both games: flames roaring from the
// exhausts, blue at the root going orange, flickering; and the view widening as you surge forward.
import * as THREE from "three";

/** The field of view's scale at full burn (the view widens as you surge). */
export const NITRO_FOV = 1.18;
const FOV_RATE = 6; // a second: how fast the view widens, and settles back

/**
 * The exhaust flames: one at each of `at` (x, y, z in the vehicle's own space, its back along +z), each an outer
 * orange cone round an inner blue-white one, glowing (lit after dark too, and in the native ports), pointing back.
 */
export function buildNitroFlames(at: [number, number, number][], size = 1): THREE.Group {
  const g = new THREE.Group();
  g.name = "nitro";
  g.visible = false;
  const outer = new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff5a00, emissiveIntensity: 1.6, transparent: true, opacity: 0.85, depthWrite: false });
  const inner = new THREE.MeshStandardMaterial({ color: 0xbfe4ff, emissive: 0x6fb8ff, emissiveIntensity: 2, transparent: true, opacity: 0.95, depthWrite: false });
  // (a cone along +z from its root at the origin: base at the root, tip out behind)
  const cone = (r: number, len: number) => new THREE.ConeGeometry(r, len, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, len / 2);
  for (const [x, y, z] of at) {
    const flame = new THREE.Group();
    flame.position.set(x, y, z);
    // (big and bright, as a game's nitrous is: a roaring jet, its blue core and an orange plume round it, and a
    // hot glow at the pipe)
    const o = new THREE.Mesh(cone(0.32 * size, 1.5 * size), outer);
    const i = new THREE.Mesh(cone(0.18 * size, 0.95 * size), inner);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.26 * size, 12, 8), inner);
    flame.add(o, i, glow);
    g.add(flame);
  }
  return g;
}

/** The flames shown (`burning`) or hidden, each flickering in length and width at time `t` (seconds). */
export function poseNitroFlames(flames: THREE.Object3D, burning: boolean, t: number): void {
  flames.visible = burning;
  if (!burning) return;
  flames.children.forEach((f, k) => {
    const flick = 0.75 + 0.25 * Math.sin(t * 47 + k * 2.1) + 0.15 * Math.sin(t * 83 + k);
    f.scale.set(0.9 + 0.2 * Math.sin(t * 61 + k), 0.9 + 0.2 * Math.sin(t * 59 + k * 3), flick);
  });
}

/** The field of view's scale a step on from `current`: easing out to NITRO_FOV while `burning`, back to 1 after. */
export function nitroFov(current: number, burning: boolean, dt: number): number {
  const target = burning ? NITRO_FOV : 1;
  return current + (target - current) * (1 - Math.exp(-FOV_RATE * dt));
}

/** A vehicle's nitrous flames (its `nitro` group, found once) shown while it burns, flickering at `t` seconds. */
export function showNitro(vehicle: THREE.Object3D, burning: boolean, t: number): void {
  if (!("nitro" in vehicle.userData)) vehicle.userData.nitro = vehicle.getObjectByName("nitro") ?? false;
  const f = vehicle.userData.nitro as THREE.Object3D | false;
  if (f) poseNitroFlames(f, burning, t);
}
