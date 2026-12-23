/**
 * Footprints as solids.bin has them: a u32 count, then each as a u32 number of values and that many f32 x, z pairs;
 * then how many come first as buildings and the castle, and how many fences follow; those first ones' tops (f32
 * each); then those that don't start at the ground (a u32 count, then a u32 index and an f32 bottom each).
 */
export function encodeSolids(solids: number[][], built: number, fenced: number, tops: number[], bottoms: number[]): ArrayBuffer {
  const values = solids.reduce((s, f) => s + f.length, 0);
  const raised = bottoms.slice(0, built).flatMap((b, k) => (Number.isFinite(b) ? [[k, b] as const] : []));
  const buf = new ArrayBuffer(4 + solids.length * 4 + values * 4 + 8 + built * 4 + 4 + raised.length * 8);
  const view = new DataView(buf);
  let at = 0;
  view.setUint32(at, solids.length, true);
  at += 4;
  for (const f of solids) {
    view.setUint32(at, f.length, true);
    at += 4;
    for (const v of f) {
      view.setFloat32(at, v, true);
      at += 4;
    }
  }
  view.setUint32(at, built, true);
  view.setUint32(at + 4, fenced, true); // (the fences, right after: hopped in a jump)
  tops.slice(0, built).forEach((top, k) => view.setFloat32(at + 8 + k * 4, top, true));
  let b = at + 8 + built * 4;
  view.setUint32(b, raised.length, true);
  b += 4;
  for (const [k, bottom] of raised) {
    view.setUint32(b, k, true);
    view.setFloat32(b + 4, bottom, true);
    b += 8;
  }
  return buf;
}
