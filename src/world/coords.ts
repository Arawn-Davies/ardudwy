/** British National Grid <-> world. World is metres, X east, Z south. */
export type Origin = { e: number; n: number };

export function bngToWorld(e: number, n: number, o: Origin): { x: number; z: number } {
  return { x: e - o.e, z: o.n - n };
}

export function worldToBng(x: number, z: number, o: Origin): { e: number; n: number } {
  return { e: o.e + x, n: o.n - z };
}
