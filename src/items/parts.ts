// Making vehicle meshes in code from coloured parts, merged into one geometry a colour: the bicycle, the motorbike.
import * as THREE from "three";

export type Parts = THREE.BufferGeometry[];

/** `g` coloured `hex` (by vertex), into `parts`. */
export function painted(parts: Parts, g: THREE.BufferGeometry, hex: number): void {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) rgb.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
  parts.push(g.index ? g.toNonIndexed() : g);
}

/** A tube from `a` to `b`, `r` thick, coloured `hex`. */
export function tube(parts: Parts, a: THREE.Vector3, b: THREE.Vector3, r: number, hex: number): void {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r, r, len, 6, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  painted(parts, g, hex);
}
