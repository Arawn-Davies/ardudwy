import type { HeightEncoding } from "./manifest";

/** Decode a little-endian uint16 height file into metres. */
export function decodeHeights(buf: ArrayBuffer, samples: number, enc: HeightEncoding): Float32Array {
  const expected = samples * samples * 2;
  if (buf.byteLength !== expected) {
    throw new Error(`expected ${expected} bytes, got ${buf.byteLength}`);
  }
  const view = new DataView(buf);
  const out = new Float32Array(samples * samples);
  for (let i = 0; i < out.length; i++) {
    out[i] = view.getUint16(i * 2, true) * enc.scale + enc.offset;
  }
  return out;
}

/** Bilinear height at a position local to the grid's north-west corner, clamped to the grid. */
export function sampleHeight(
  heights: Float32Array,
  samples: number,
  spacing: number,
  localX: number,
  localZ: number,
): number {
  const max = samples - 1;
  const gx = Math.min(Math.max(localX / spacing, 0), max);
  const gz = Math.min(Math.max(localZ / spacing, 0), max);
  const i0 = Math.min(Math.floor(gx), max - 1);
  const j0 = Math.min(Math.floor(gz), max - 1);
  const fx = gx - i0;
  const fz = gz - j0;
  const at = (i: number, j: number) => heights[j * samples + i];
  const top = at(i0, j0) * (1 - fx) + at(i0 + 1, j0) * fx;
  const bottom = at(i0, j0 + 1) * (1 - fx) + at(i0 + 1, j0 + 1) * fx;
  return top * (1 - fz) + bottom * fz;
}

/** Decode a rectangular little-endian uint16 grid into metres; raw 0 means empty (NaN). */
export function decodeGrid(
  buf: ArrayBuffer,
  cols: number,
  rows: number,
  enc: HeightEncoding,
): Float32Array {
  const expected = cols * rows * 2;
  if (buf.byteLength !== expected) {
    throw new Error(`expected ${expected} bytes, got ${buf.byteLength}`);
  }
  const view = new DataView(buf);
  const out = new Float32Array(cols * rows);
  for (let i = 0; i < out.length; i++) {
    const raw = view.getUint16(i * 2, true);
    out[i] = raw === 0 ? NaN : raw * enc.scale + enc.offset;
  }
  return out;
}

/**
 * Height of the drawn terrain surface at a position local to the grid's
 * north-west corner: the same triangles as buildTerrainGeometry at `stride`
 * (each cell split along its south-west to north-east diagonal), clamped to
 * the grid.
 */
export function sampleSurface(
  heights: Float32Array,
  samples: number,
  spacing: number,
  stride: number,
  localX: number,
  localZ: number,
): number {
  const cell = spacing * stride;
  const cells = (samples - 1) / stride;
  const gx = Math.min(Math.max(localX / cell, 0), cells);
  const gz = Math.min(Math.max(localZ / cell, 0), cells);
  const i0 = Math.min(Math.floor(gx), cells - 1);
  const j0 = Math.min(Math.floor(gz), cells - 1);
  const u = gx - i0;
  const v = gz - j0;
  const at = (i: number, j: number) => heights[j * stride * samples + i * stride];
  const a = at(i0, j0);
  const b = at(i0, j0 + 1);
  const c = at(i0 + 1, j0);
  if (u + v <= 1) return a + u * (c - a) + v * (b - a);
  const d = at(i0 + 1, j0 + 1);
  return d + (1 - u) * (b - d) + (1 - v) * (c - d);
}
