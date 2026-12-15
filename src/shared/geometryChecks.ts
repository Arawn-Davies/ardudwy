// Checks on drawn shapes, for tests: whether a closed one is wound outwards (drawn inside out, its front faces
// are its inside, and the camera sees its far inner wall lit backwards).
import * as THREE from "three";

/** The signed volume a closed geometry's triangles enclose: positive wound outwards, negative inside out. */
export function signedVolume(g: THREE.BufferGeometry): number {
  const p = g.getAttribute("position");
  const idx = g.getIndex();
  const n = idx ? idx.count : p.count;
  const at = (k: number) => new THREE.Vector3().fromBufferAttribute(p, idx ? idx.getX(k) : k);
  let v = 0;
  for (let k = 0; k + 2 < n; k += 3) v += at(k).dot(at(k + 1).cross(at(k + 2))) / 6;
  return v;
}

/** A mesh's box in its root's space. */
export function boxOf(o: THREE.Object3D, root: THREE.Object3D): THREE.Box3 {
  root.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(o);
}

/** The heights where a vertical line at (x, z) crosses a geometry's triangles, lowest first. */
export function crossings(g: THREE.BufferGeometry, x: number, z: number): number[] {
  const p = g.getAttribute("position");
  const idx = g.getIndex();
  const n = idx ? idx.count : p.count;
  const at = (k: number) => new THREE.Vector3().fromBufferAttribute(p, idx ? idx.getX(k) : k);
  const ray = new THREE.Ray(new THREE.Vector3(x, 100, z), new THREE.Vector3(0, -1, 0));
  const out: number[] = [];
  const hit = new THREE.Vector3();
  for (let k = 0; k + 2 < n; k += 3) if (ray.intersectTriangle(at(k), at(k + 1), at(k + 2), false, hit)) out.push(hit.y);
  return out.sort((a, b) => a - b);
}
