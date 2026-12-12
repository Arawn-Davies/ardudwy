import * as THREE from "three";

/**
 * Terrain geometry from a square height grid.
 *
 * Vertices sit at local (i * spacing, height, j * spacing) for every
 * `stride`-th sample. Normals come from the full-resolution heights.
 */
export function buildTerrainGeometry(
  heights: Float32Array,
  samples: number,
  spacing: number,
  stride: number,
): THREE.BufferGeometry {
  if (stride < 1 || (samples - 1) % stride !== 0) {
    throw new Error(`stride ${stride} does not divide ${samples - 1} cells`);
  }
  const n = (samples - 1) / stride + 1;
  const max = samples - 1;
  const positions = new Float32Array(n * n * 3);
  const normals = new Float32Array(n * n * 3);
  const h = (i: number, j: number) => heights[j * samples + i];

  for (let vj = 0; vj < n; vj++) {
    for (let vi = 0; vi < n; vi++) {
      const i = vi * stride;
      const j = vj * stride;
      const o = (vj * n + vi) * 3;
      positions[o] = i * spacing;
      positions[o + 1] = h(i, j);
      positions[o + 2] = j * spacing;

      const i0 = Math.max(i - 1, 0);
      const i1 = Math.min(i + 1, max);
      const j0 = Math.max(j - 1, 0);
      const j1 = Math.min(j + 1, max);
      const nx = (h(i0, j) - h(i1, j)) / ((i1 - i0) * spacing);
      const nz = (h(i, j0) - h(i, j1)) / ((j1 - j0) * spacing);
      const len = Math.hypot(nx, 1, nz);
      normals[o] = nx / len;
      normals[o + 1] = 1 / len;
      normals[o + 2] = nz / len;
    }
  }

  const cells = n - 1;
  const index = new Uint32Array(cells * cells * 6);
  let k = 0;
  for (let vj = 0; vj < cells; vj++) {
    for (let vi = 0; vi < cells; vi++) {
      const a = vj * n + vi;
      const b = a + n;
      index[k++] = a;
      index[k++] = b;
      index[k++] = a + 1;
      index[k++] = b;
      index[k++] = b + 1;
      index[k++] = a + 1;
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}
