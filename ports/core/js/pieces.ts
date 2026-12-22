/**
 * A packed mesh's positions are 16 bits across its own extent. One mesh as wide as a county (its bridges, its
 * water) was then on a grid of a metre: the bridges' slabs stood off their decks, the rivers' banks in steps. Those
 * are packed in pieces instead, each a cell of the map.
 */
import * as THREE from "three";

/** The cell such a mesh is cut in, and the widest one packed whole (metres): 3 cm a step. */
export const WIDE = 2048;

export function tooWide(g: THREE.BufferGeometry): boolean {
  if (!g.getAttribute("position")?.count) return false;
  if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox!;
  return Math.max(b.max.x - b.min.x, b.max.z - b.min.z) > WIDE;
}

/** `g`'s triangles in a geometry for each cell of `size` their middles are in (positions and normals; unindexed). */
export function piecesByTile(g: THREE.BufferGeometry, size: number): THREE.BufferGeometry[] {
  const flat = g.index ? g.toNonIndexed() : g;
  const pos = flat.getAttribute("position"), nor = flat.getAttribute("normal");
  const byTile = new Map<string, number[]>();
  for (let t = 0; t + 2 < pos.count; t += 3) {
    const x = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3, z = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3;
    const key = `${Math.floor(x / size)}_${Math.floor(z / size)}`;
    (byTile.get(key) ?? byTile.set(key, []).get(key)!).push(t);
  }
  return [...byTile.values()].map((tris) => {
    const p = new Float32Array(tris.length * 9), n = new Float32Array(tris.length * 9);
    tris.forEach((t, k) => {
      for (let v = 0; v < 3; v++)
        for (let c = 0; c < 3; c++) {
          p[k * 9 + v * 3 + c] = pos.getComponent(t + v, c);
          if (nor) n[k * 9 + v * 3 + c] = nor.getComponent(t + v, c);
        }
    });
    const piece = new THREE.BufferGeometry();
    piece.setAttribute("position", new THREE.BufferAttribute(p, 3));
    if (nor) piece.setAttribute("normal", new THREE.BufferAttribute(n, 3));
    else piece.computeVertexNormals();
    return piece;
  });
}
