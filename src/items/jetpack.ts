// The jetpack you wear, the same in both games: two tanks on a frame, straps over the shoulders, arms with grips
// under your hands, and a flame out of each nozzle (player/onFoot.ts flies it).
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildNitroFlames, poseNitroFlames } from "../player/nitroFx";

const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
const tube = (from: [number, number, number], to: [number, number, number], r: number) => {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), d = b.clone().sub(a);
  return new THREE.CylinderGeometry(r, r, d.length(), 10)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))
    .translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
    .toNonIndexed();
};

/** Hidden till it's worn. Hang it on the figure's torso (its origin the hips, the front -z). */
export function buildJetpack(): THREE.Group {
  const g = new THREE.Group();
  g.name = "jetpack";
  g.visible = false;
  const paint = new THREE.MeshStandardMaterial({ color: 0xb9402c, roughness: 0.38, metalness: 0.3 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: 0.75 });
  const tanks: THREE.BufferGeometry[] = [], metal: THREE.BufferGeometry[] = [], black: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    // a tank, domed at both ends, banded, on a flared nozzle
    tanks.push(new THREE.CapsuleGeometry(0.085, 0.3, 8, 20).translate(s * 0.105, 0.34, 0.25).toNonIndexed());
    for (const y of [0.22, 0.46]) metal.push(new THREE.CylinderGeometry(0.089, 0.089, 0.022, 20).translate(s * 0.105, y, 0.25).toNonIndexed());
    metal.push(new THREE.CylinderGeometry(0.034, 0.068, 0.12, 18, 1, true).translate(s * 0.105, 0.055, 0.25).toNonIndexed());
    metal.push(new THREE.CylinderGeometry(0.03, 0.022, 0.05, 12).translate(s * 0.105, 0.62, 0.25 - 0.005).toNonIndexed());
    // over the shoulder, down the chest, and round under the arm
    black.push(box(0.045, 0.02, 0.3, s * 0.115, 0.6, 0.02), box(0.045, 0.34, 0.016, s * 0.115, 0.43, -0.152), box(0.045, 0.34, 0.03, s * 0.115, 0.43, 0.15));
    // the arms forward to the grips, a trigger on each
    metal.push(tube([s * 0.19, 0.2, 0.22], [s * 0.33, 0.17, 0.05], 0.011), tube([s * 0.33, 0.17, 0.05], [s * 0.33, 0.2, -0.26], 0.011));
    black.push(tube([s * 0.33, 0.17, -0.26], [s * 0.33, 0.29, -0.28], 0.017));
  }
  black.push(box(0.2, 0.36, 0.045, 0, 0.36, 0.17), box(0.27, 0.035, 0.018, 0, 0.36, -0.158));
  metal.push(box(0.06, 0.1, 0.07, 0, 0.42, 0.23), tube([-0.105, 0.6, 0.245], [0.105, 0.6, 0.245], 0.012));
  for (const [parts, material] of [[tanks, paint], [metal, steel], [black, dark]] as const) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    mesh.castShadow = true;
    g.add(mesh);
  }
  const flames = buildNitroFlames([[-0.105, 0, 0], [0.105, 0, 0]], 0.62);
  flames.name = "jets";
  // (seen by day, against your legs: brighter than a car's, less to see through)
  const [outer, inner] = (flames.children[0].children as THREE.Mesh[]).map((m) => m.material as THREE.MeshStandardMaterial);
  outer.opacity = 0.72;
  outer.color.setHex(0xffa23a);
  outer.emissive.setHex(0xff7a10);
  inner.opacity = 0.96;
  inner.color.setHex(0xf4fbff);
  inner.emissive.setHex(0xaadcff);
  flames.position.set(0, 0.0, 0.25);
  flames.rotation.x = Math.PI / 2; // (their back is down)
  g.add(flames);
  return g;
}

/** The pack shown if `worn`, its flames as long as it's pushing (`lit`, 0 to 1), at `t` seconds. */
export function showJetpack(pack: THREE.Object3D, worn: boolean, lit: number, t: number): void {
  pack.visible = worn;
  const jets = pack.getObjectByName("jets")!;
  poseNitroFlames(jets, worn && lit > 0.05, t);
  jets.scale.set(0.8 + 0.2 * lit, 0.8 + 0.2 * lit, 0.25 + 0.6 * lit);
}
