import * as THREE from "three";

/**
 * Columns for a grid of structure heights (NaN = empty cell), local to the
 * grid's north-west corner. Each filled cell gets a top; a wall is drawn on
 * every side that stands above its neighbour, down to that neighbour's top or,
 * at the outside, to `baseAt(i, j)`.
 */
/**
 * Fill the survey's one-cell dropouts in a structure's heights (`cols` by `rows`, NaN where there's nothing): a
 * cell missing between two that are there, either side of it (east and west, else north and south), takes their
 * mean. Wider gaps (a real opening) and the edges stay as they are. In place.
 */
export function fillDropouts(heights: Float32Array, cols: number, rows: number): void {
  const was = heights.slice();
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= cols || j >= rows ? NaN : was[j * cols + i]);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      if (!Number.isNaN(was[j * cols + i])) continue;
      const w = at(i - 1, j), e = at(i + 1, j), n = at(i, j - 1), so = at(i, j + 1);
      if (!Number.isNaN(w) && !Number.isNaN(e)) heights[j * cols + i] = (w + e) / 2;
      else if (!Number.isNaN(n) && !Number.isNaN(so)) heights[j * cols + i] = (n + so) / 2;
    }
}

export function buildStructureGeometry(
  heights: Float32Array,
  cols: number,
  rows: number,
  cell: number,
  baseAt: (i: number, j: number) => number,
  /** A passage's lintel: where a cell is open below (a path through the wall), how high its masonry starts. */
  lintelAt: (i: number, j: number) => number | undefined = () => undefined,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  type V = [number, number, number];
  const quad = (a: V, b: V, c: V, d: V, n: V) => {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let k = 0; k < 6; k++) normals.push(...n);
  };
  const at = (i: number, j: number) =>
    i < 0 || j < 0 || i >= cols || j >= rows ? NaN : heights[j * cols + i];

  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const h = at(i, j);
      if (Number.isNaN(h)) continue;
      const x0 = i * cell;
      const x1 = x0 + cell;
      const z0 = j * cell;
      const z1 = z0 + cell;
      quad([x0, h, z0], [x0, h, z1], [x1, h, z1], [x1, h, z0], [0, 1, 0]);

      // (a passage: open below its lintel, its underside seen from the path)
      const lintel = lintelAt(i, j);
      const bottom = lintel ?? baseAt(i, j);
      if (lintel !== undefined) quad([x0, lintel, z0], [x1, lintel, z0], [x1, lintel, z1], [x0, lintel, z1], [0, -1, 0]);
      // a side, from lo to hi where it shows: what a neighbour doesn't cover (none; a lower one; a passage's
      // opening below its lintel)
      const side = (ni: number, nj: number, face: (lo: number, hi: number) => void) => {
        const nh = at(ni, nj);
        if (Number.isNaN(nh)) return face(bottom, h);
        const under = lintelAt(ni, nj);
        if (under !== undefined && under > bottom) face(bottom, Math.min(h, under));
        const lo = Math.max(bottom, nh);
        if (lo < h) face(lo, h);
      };
      side(i - 1, j, (lo, hi) => quad([x0, lo, z0], [x0, lo, z1], [x0, hi, z1], [x0, hi, z0], [-1, 0, 0]));
      side(i + 1, j, (lo, hi) => quad([x1, lo, z1], [x1, lo, z0], [x1, hi, z0], [x1, hi, z1], [1, 0, 0]));
      side(i, j - 1, (lo, hi) => quad([x1, lo, z0], [x0, lo, z0], [x0, hi, z0], [x1, hi, z0], [0, 0, -1]));
      side(i, j + 1, (lo, hi) => quad([x0, lo, z1], [x1, lo, z1], [x1, hi, z1], [x0, hi, z1], [0, 0, 1]));
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(normals), 3));
  g.computeBoundingSphere();
  return g;
}
