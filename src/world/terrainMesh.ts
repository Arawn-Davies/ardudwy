import * as THREE from "three";

export type TerrainOptions = {
  /** Build only part of the grid: `ni` x `nj` cells of spacing starting at sample (i0, j0). */
  window?: { i0: number; j0: number; ni: number; nj: number };
  /** Hang a vertical flange this many metres below every edge, to hide gaps between neighbours. */
  skirt?: number;
  /** Write the colour of height sample (i, j) into `out`; gives the geometry vertex colours. */
  colour?: (i: number, j: number, out: number[]) => void;
};

/**
 * Terrain geometry from a square height grid.
 *
 * Vertices sit at local (i * spacing, height, j * spacing) for every
 * `stride`-th sample; a window keeps those positions, so pieces of one grid
 * fit together. Normals come from the full-resolution heights.
 */
export function buildTerrainGeometry(
  heights: Float32Array,
  samples: number,
  spacing: number,
  stride: number,
  options: TerrainOptions = {},
): THREE.BufferGeometry {
  if (stride < 1 || (samples - 1) % stride !== 0) {
    throw new Error(`stride ${stride} does not divide ${samples - 1} cells`);
  }
  const max = samples - 1;
  const win = options.window ?? { i0: 0, j0: 0, ni: max, nj: max };
  if (
    [win.i0, win.j0, win.ni, win.nj].some((v) => v % stride !== 0) ||
    win.ni <= 0 ||
    win.nj <= 0 ||
    win.i0 < 0 ||
    win.j0 < 0 ||
    win.i0 + win.ni > max ||
    win.j0 + win.nj > max
  ) {
    throw new Error("window must lie inside the grid on multiples of the stride");
  }
  const nx = win.ni / stride + 1;
  const nz = win.nj / stride + 1;
  const skirt = options.skirt ?? 0;
  const edgeVertices = skirt > 0 ? 2 * (nx + nz) : 0;
  const positions = new Float32Array((nx * nz + edgeVertices) * 3);
  const normals = new Float32Array((nx * nz + edgeVertices) * 3);
  const colours = options.colour ? new Float32Array((nx * nz + edgeVertices) * 3) : undefined;
  const rgb = [0, 0, 0];
  const h = (i: number, j: number) => heights[j * samples + i];

  for (let vj = 0; vj < nz; vj++) {
    for (let vi = 0; vi < nx; vi++) {
      const i = win.i0 + vi * stride;
      const j = win.j0 + vj * stride;
      const o = (vj * nx + vi) * 3;
      positions[o] = i * spacing;
      positions[o + 1] = h(i, j);
      positions[o + 2] = j * spacing;

      const i0 = Math.max(i - 1, 0);
      const i1 = Math.min(i + 1, max);
      const j0 = Math.max(j - 1, 0);
      const j1 = Math.min(j + 1, max);
      const sx = (h(i0, j) - h(i1, j)) / ((i1 - i0) * spacing);
      const sz = (h(i, j0) - h(i, j1)) / ((j1 - j0) * spacing);
      const len = Math.hypot(sx, 1, sz);
      normals[o] = sx / len;
      normals[o + 1] = 1 / len;
      normals[o + 2] = sz / len;
      if (colours && options.colour) {
        options.colour(i, j, rgb);
        colours[o] = rgb[0];
        colours[o + 1] = rgb[1];
        colours[o + 2] = rgb[2];
      }
    }
  }

  const cellsX = nx - 1;
  const cellsZ = nz - 1;
  const skirtQuads = skirt > 0 ? 2 * (cellsX + cellsZ) : 0;
  const index = new Uint32Array((cellsX * cellsZ + skirtQuads) * 6);
  let k = 0;
  for (let vj = 0; vj < cellsZ; vj++) {
    for (let vi = 0; vi < cellsX; vi++) {
      const a = vj * nx + vi;
      const b = a + nx;
      index[k++] = a;
      index[k++] = b;
      index[k++] = a + 1;
      index[k++] = b;
      index[k++] = b + 1;
      index[k++] = a + 1;
    }
  }

  if (skirt > 0) {
    let next = nx * nz;
    // Each edge as the top vertices in order, and whether its outward face
    // needs the first or the second winding.
    const edges: { top: number[]; flip: boolean }[] = [
      { top: Array.from({ length: nx }, (_, i) => i), flip: false }, // north, facing -z
      { top: Array.from({ length: nx }, (_, i) => (nz - 1) * nx + i), flip: true }, // south, +z
      { top: Array.from({ length: nz }, (_, j) => j * nx), flip: true }, // west, -x
      { top: Array.from({ length: nz }, (_, j) => j * nx + nx - 1), flip: false }, // east, +x
    ];
    for (const edge of edges) {
      const bottom = edge.top.map((t) => {
        const v = next++;
        positions[v * 3] = positions[t * 3];
        positions[v * 3 + 1] = positions[t * 3 + 1] - skirt;
        positions[v * 3 + 2] = positions[t * 3 + 2];
        normals[v * 3] = normals[t * 3];
        normals[v * 3 + 1] = normals[t * 3 + 1];
        normals[v * 3 + 2] = normals[t * 3 + 2];
        if (colours) {
          colours[v * 3] = colours[t * 3];
          colours[v * 3 + 1] = colours[t * 3 + 1];
          colours[v * 3 + 2] = colours[t * 3 + 2];
        }
        return v;
      });
      for (let e = 0; e < edge.top.length - 1; e++) {
        const t0 = edge.top[e];
        const t1 = edge.top[e + 1];
        const b0 = bottom[e];
        const b1 = bottom[e + 1];
        if (edge.flip) {
          index[k++] = t0; index[k++] = b0; index[k++] = t1;
          index[k++] = t1; index[k++] = b0; index[k++] = b1;
        } else {
          index[k++] = t0; index[k++] = t1; index[k++] = b0;
          index[k++] = t1; index[k++] = b1; index[k++] = b0;
        }
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  if (colours) g.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}
