import * as THREE from "three";

export type Barrier = { id: string; kind: string; points: number[] };

/** Height, thickness and colour of each kind of barrier. */
export const BARRIER_KINDS: Record<string, { height: number; thickness: number; colour: number }> = {
  wall: { height: 1.1, thickness: 0.5, colour: 0x8b877d }, // drystone
  hedge: { height: 1.6, thickness: 0.9, colour: 0x3f5a2c },
  fence: { height: 1.0, thickness: 0.08, colour: 0x6b5a45 },
};
const SUNK = 0.3; // metres below the ground, so slopes leave no gap
const STEP = 2; // metres between cross-sections

export function parseBarriers(json: unknown): Barrier[] {
  const list = (json as { barriers?: unknown } | null)?.barriers;
  if (!Array.isArray(list)) throw new Error("barriers: expected an object with a barriers array");
  return list.map((b, i) => {
    const path = `barriers[${i}]`;
    const o = (b ?? {}) as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.kind !== "string") throw new Error(`${path} needs an id and a kind`);
    const pts = o.points;
    if (!Array.isArray(pts) || pts.length < 4 || pts.length % 2 !== 0 || !pts.every((v) => Number.isFinite(v))) {
      throw new Error(`${path}.points must be an even list of at least four numbers`);
    }
    return { id: o.id, kind: o.kind, points: pts as number[] };
  });
}

/** One merged geometry for every barrier of `kind`: two sides and a top, following the ground. */
export function buildBarrierGeometry(
  barriers: Barrier[],
  kind: string,
  groundHeight: (x: number, z: number) => number,
): THREE.BufferGeometry {
  const spec = BARRIER_KINDS[kind];
  const pos: number[] = [];
  const nor: number[] = [];
  const index: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], n: number[]) => {
    const base = pos.length / 3;
    for (const v of [a, b, c, d]) {
      pos.push(...v);
      nor.push(...n);
    }
    // wind so the front face is on the normal's side
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cross = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] >= 0) index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else index.push(base, base + 2, base + 1, base, base + 3, base + 2);
  };
  for (const b of barriers) {
    if (b.kind !== kind || !spec) continue;
    const half = spec.thickness / 2;
    for (let i = 0; i + 3 < b.points.length; i += 2) {
      const x0 = b.points[i], z0 = b.points[i + 1], x1 = b.points[i + 2], z1 = b.points[i + 3];
      const len = Math.hypot(x1 - x0, z1 - z0);
      if (len === 0) continue;
      const dx = (x1 - x0) / len;
      const dz = (z1 - z0) / len;
      const nx = -dz;
      const nz = dx;
      const steps = Math.max(1, Math.ceil(len / STEP));
      for (let s = 0; s < steps; s++) {
        const ax = x0 + (x1 - x0) * (s / steps), az = z0 + (z1 - z0) * (s / steps);
        const bx = x0 + (x1 - x0) * ((s + 1) / steps), bz = z0 + (z1 - z0) * ((s + 1) / steps);
        const ga = groundHeight(ax, az), gb = groundHeight(bx, bz);
        const ta = ga + spec.height, tb = gb + spec.height;
        for (const side of [-1, 1]) {
          const ox = nx * half * side, oz = nz * half * side;
          quad([ax + ox, ga - SUNK, az + oz], [bx + ox, gb - SUNK, bz + oz], [bx + ox, tb, bz + oz], [ax + ox, ta, az + oz], [nx * side, 0, nz * side]);
        }
        quad(
          [ax - nx * half, ta, az - nz * half],
          [bx - nx * half, tb, bz - nz * half],
          [bx + nx * half, tb, bz + nz * half],
          [ax + nx * half, ta, az + nz * half],
          [0, 1, 0],
        );
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nor), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
  g.computeBoundingSphere();
  return g;
}
