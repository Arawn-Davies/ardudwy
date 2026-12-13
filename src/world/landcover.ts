import * as THREE from "three";

/** Ground colours by land-cover class name (sRGB). Unknown classes are drawn as grass. */
const COLOURS: Record<string, number> = {
  grass: 0x5d7b42,
  field: 0x7b964c,
  gardens: 0x657f48,
  fairway: 0x6e9a46,
  heath: 0x6d6a3c,
  woodland: 0x3d5530,
  marsh: 0x58684a,
  sand: 0xcdbf90,
  rock: 0x7b776d,
  shore: 0x9c9379,
};

/** Read a square uint8 land-cover grid, checking its size. */
export function decodeCover(buf: ArrayBuffer, samples: number): Uint8Array {
  const expected = samples * samples;
  if (buf.byteLength !== expected) throw new Error(`expected ${expected} bytes, got ${buf.byteLength}`);
  return new Uint8Array(buf);
}

/**
 * A colour for each height sample (i, j) of a tile, from its land cover, as
 * linear RGB written into `out`. Cover samples are `step` height samples apart.
 * `variation` makes neighbouring patches of the same ground differ a little.
 */
export function coverColourer(
  cover: Uint8Array,
  coverSamples: number,
  step: number,
  classes: string[],
  variation: number,
): (i: number, j: number, out: number[]) => void {
  const palette = classes.map((name) => new THREE.Color(COLOURS[name] ?? COLOURS.grass));
  const grass = new THREE.Color(COLOURS.grass);
  return (i, j, out) => {
    const ci = Math.min(coverSamples - 1, Math.round(i / step));
    const cj = Math.min(coverSamples - 1, Math.round(j / step));
    const c = palette[cover[cj * coverSamples + ci]] ?? grass;
    const h = Math.imul(i * 73856093 ^ j * 19349663, 0x5bd1e995) >>> 0;
    const k = 1 + variation * ((h & 0xffff) / 32768 - 1);
    out[0] = c.r * k;
    out[1] = c.g * k;
    out[2] = c.b * k;
  };
}
