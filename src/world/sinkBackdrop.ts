/**
 * The distant ground (the backdrop) kept below another world's tiles laid over it. Each world's own is built that way
 * by the pipeline (backdrop.py); where one world's runs on under a neighbour's, it isn't, and its hills came up
 * through the neighbour's fields. The native ports' rule too (ports/core/src/pack.cpp sinkBackdrop).
 */
import type { HeightEncoding } from "./manifest";

const SQUARE = 64; // metres: the tiles' ground taken by its lowest in each
const CLEARANCE = 5; // metres kept below it (the pipeline's own)

/** Lower `heights` (a grid `spacing` apart, its corner at (x0, z0)) to CLEARANCE below the lowest ground within a sample
 * of each point. `ground`: the tiles' heights as their file has them, `n` by `n` each, in their order. The box of the
 * grid's points changed (first and last, both ways), or undefined if none were. */
export function sinkUnder(
  heights: Float32Array,
  { samples, spacing, x0, z0 }: { samples: number; spacing: number; x0: number; z0: number },
  tiles: { tx: number; tz: number }[],
  ground: Uint16Array,
  n: number,
  tileSize: number,
  height: HeightEncoding,
): { i0: number; j0: number; i1: number; j1: number } | undefined {
  const squares = Math.max(1, Math.round(tileSize / SQUARE)), side = tileSize / squares;
  const cells = n - 1;
  const lows = new Uint16Array(squares * squares);
  const box = { i0: Infinity, j0: Infinity, i1: -Infinity, j1: -Infinity };
  tiles.forEach(({ tx, tz }, k) => {
    const wx = tx * tileSize - x0, wz = tz * tileSize - z0; // (its corner, from the grid's)
    const end = (samples - 1) * spacing + spacing;
    if (wx + tileSize < -spacing || wz + tileSize < -spacing || wx > end || wz > end) return;
    lows.fill(65535);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const v = ground[(k * n + j) * n + i];
        // (a sample on the line between two squares is in both)
        const a = (i * squares) / cells, b = (j * squares) / cells;
        for (let sj = Math.max(0, Math.ceil(b) - 1); sj <= Math.min(squares - 1, Math.floor(b)); sj++)
          for (let si = Math.max(0, Math.ceil(a) - 1); si <= Math.min(squares - 1, Math.floor(a)); si++)
            if (v < lows[sj * squares + si]) lows[sj * squares + si] = v;
      }
    for (let sj = 0; sj < squares; sj++)
      for (let si = 0; si < squares; si++) {
        const top = lows[sj * squares + si] * height.scale + height.offset - CLEARANCE;
        const qx = wx + si * side, qz = wz + sj * side;
        const i1 = Math.min(samples - 1, Math.floor((qx + side + spacing) / spacing)), j1 = Math.min(samples - 1, Math.floor((qz + side + spacing) / spacing));
        for (let j = Math.max(0, Math.ceil((qz - spacing) / spacing)); j <= j1; j++)
          for (let i = Math.max(0, Math.ceil((qx - spacing) / spacing)); i <= i1; i++)
            if (heights[j * samples + i] > top) {
              heights[j * samples + i] = top;
              box.i0 = Math.min(box.i0, i), box.i1 = Math.max(box.i1, i), box.j0 = Math.min(box.j0, j), box.j1 = Math.max(box.j1, j);
            }
      }
  });
  return box.i1 >= box.i0 ? box : undefined;
}
