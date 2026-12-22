/**
 * The sea on the maps (the web game's corner and big map, and the bake's map picture for the native ports): ground
 * at or below the region's sea level is sea, as the game draws it; where no ground is known (past the last tiles, out
 * in the bay) it's sea only if it joins the sea, so a county with no coast (Leicestershire) gets none; and the land
 * along the sea is its coast, drawn as a line between them.
 */

export const LAND = 0;
export const SEA = 1;
export const COAST = 2;

/**
 * Every cell of a `cols` × `rows` grid as LAND, SEA or COAST (row by row). `at(col, row)` is the ground's height
 * there, undefined where none is known.
 */
export function seaCells(o: { cols: number; rows: number; at: (col: number, row: number) => number | undefined; seaLevel: number }): Uint8Array {
  const { cols, rows } = o;
  const n = cols * rows;
  const cells = new Uint8Array(n); // LAND
  const unknown = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0, tail = 0;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const h = o.at(c, r);
      if (h === undefined) unknown[i] = 1;
      else if (h <= o.seaLevel) {
        cells[i] = SEA;
        queue[tail++] = i;
      }
    }
  // the unknown joined to the sea, out from it (across, not corner to corner)
  const reach = (j: number) => {
    if (unknown[j] && cells[j] !== SEA) {
      cells[j] = SEA;
      queue[tail++] = j;
    }
  };
  while (head < tail) {
    const i = queue[head++];
    const c = i % cols;
    if (c > 0) reach(i - 1);
    if (c < cols - 1) reach(i + 1);
    if (i >= cols) reach(i - cols);
    if (i < n - cols) reach(i + cols);
  }
  // the coast: land beside the sea
  for (let i = 0; i < n; i++) {
    if (cells[i] !== LAND) continue;
    const c = i % cols;
    if ((c > 0 && cells[i - 1] === SEA) || (c < cols - 1 && cells[i + 1] === SEA) || (i >= cols && cells[i - cols] === SEA) || (i < n - cols && cells[i + cols] === SEA)) cells[i] = COAST;
  }
  return cells;
}
