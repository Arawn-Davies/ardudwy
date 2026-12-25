import { type Job, finish } from "../shared/slices";
import * as THREE from "three";
import { region } from "../region/active";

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
/** Rings of wall smaller than this (m²) are solid blocks: a plinth, a bin store, a planter. */
const SOLID_RING = 12;

/**
 * A closed ring of wall small enough to be a solid block (its outline, without the closing point), or
 * undefined: an open run, or a ring round a yard (walls about something, not a block).
 */
export function smallRing(points: number[]): number[] | undefined {
  const last = points.length - 2;
  if (points.length < 8 || Math.hypot(points[0] - points[last], points[1] - points[last + 1]) > 1e-3) return undefined;
  const ring = points.slice(0, last);
  let area = 0;
  for (let i = 0; i < ring.length; i += 2) {
    const j = (i + 2) % ring.length;
    area += ring[i] * ring[j + 1] - ring[j] * ring[i + 1];
  }
  return Math.abs(area) / 2 < SOLID_RING ? ring : undefined;
}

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
    // a small closed ring (a plinth, a bin store, a planter): one solid block, its outline raised, topped
    const ring = smallRing(b.points);
    if (ring) {
      const n = ring.length / 2;
      let cx = 0, cz = 0;
      for (let i = 0; i < n; i++) (cx += ring[i * 2] / n), (cz += ring[i * 2 + 1] / n);
      const top = (i: number) => groundHeight(ring[i * 2], ring[i * 2 + 1]) + spec.height;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ax = ring[i * 2], az = ring[i * 2 + 1], bx = ring[j * 2], bz = ring[j * 2 + 1];
        const len = Math.hypot(bx - ax, bz - az) || 1;
        let nx = (bz - az) / len, nz = -(bx - ax) / len;
        if (nx * ((ax + bx) / 2 - cx) + nz * ((az + bz) / 2 - cz) < 0) (nx = -nx), (nz = -nz); // (facing out)
        quad([ax, groundHeight(ax, az) - SUNK, az], [bx, groundHeight(bx, bz) - SUNK, bz], [bx, top(j), bz], [ax, top(i), az], [nx, 0, nz]);
      }
      const tris = THREE.ShapeUtils.triangulateShape(Array.from({ length: n }, (_, i) => new THREE.Vector2(ring[i * 2], ring[i * 2 + 1])), []);
      for (const [i, j, k] of tris) {
        const base = pos.length / 3;
        for (const v of [i, j, k]) {
          pos.push(ring[v * 2], top(v), ring[v * 2 + 1]);
          nor.push(0, 1, 0);
        }
        // (wound to face up)
        const ux = ring[j * 2] - ring[i * 2], uz = ring[j * 2 + 1] - ring[i * 2 + 1], wx = ring[k * 2] - ring[i * 2], wz = ring[k * 2 + 1] - ring[i * 2 + 1];
        if (uz * wx - ux * wz >= 0) index.push(base, base + 1, base + 2);
        else index.push(base, base + 2, base + 1);
      }
      continue;
    }
    const half = spec.thickness / 2;
    // close both ends of the run: a face across the thickness, facing away along the line
    const cap = (x: number, z: number, dx: number, dz: number) => {
      const nx = -dz, nz = dx;
      const g = groundHeight(x, z);
      quad(
        [x - nx * half, g - SUNK, z - nz * half],
        [x + nx * half, g - SUNK, z + nz * half],
        [x + nx * half, g + spec.height, z + nz * half],
        [x - nx * half, g + spec.height, z - nz * half],
        [dx, 0, dz],
      );
    };
    {
      const p = b.points;
      const last = p.length - 2;
      const l0 = Math.hypot(p[2] - p[0], p[3] - p[1]);
      const l1 = Math.hypot(p[last] - p[last - 2], p[last + 1] - p[last - 1]);
      if (l0 > 0) cap(p[0], p[1], -(p[2] - p[0]) / l0, -(p[3] - p[1]) / l0);
      if (l1 > 0) cap(p[last], p[last + 1], (p[last] - p[last - 2]) / l1, (p[last + 1] - p[last - 1]) / l1);
    }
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

/** Ways mapped as walls that are barbed-wire fences on the ground (OSM ids): the region's. */
export const BARBED_WIRE = new Set(region().barbedWire ?? []);

/** Barriers with those ways turned into barbed wire (kind "barbed"); the rest unchanged. */
export function withBarbedWire(barriers: Barrier[]): Barrier[] {
  return barriers.map((b) => (BARBED_WIRE.has(b.id.split(":")[0]) ? { ...b, kind: "barbed" } : b));
}

const POST_GAP = 2.5;
const STRANDS = [0.5, 0.85, 1.2];

/** Barbed-wire fences: wooden posts (boxes) every 2.5 m and three strands of wire (line segments) between. */
export function buildBarbedWire(
  barriers: Barrier[],
  groundHeight: (x: number, z: number) => number,
): { posts: THREE.BufferGeometry; wire: THREE.BufferGeometry } {
  const postsAt: { x: number; z: number }[] = [];
  const wire: number[] = [];
  for (const b of barriers) {
    if (b.kind !== "barbed") continue;
    let prev: { x: number; z: number } | undefined;
    for (let i = 0; i + 3 < b.points.length; i += 2) {
      const x0 = b.points[i], z0 = b.points[i + 1], x1 = b.points[i + 2], z1 = b.points[i + 3];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(len / POST_GAP));
      for (let k = i === 0 ? 0 : 1; k <= n; k++) {
        const p = { x: x0 + ((x1 - x0) * k) / n, z: z0 + ((z1 - z0) * k) / n };
        postsAt.push(p);
        if (prev) {
          const ga = groundHeight(prev.x, prev.z), gb = groundHeight(p.x, p.z);
          for (const h of STRANDS) wire.push(prev.x, ga + h, prev.z, p.x, gb + h, p.z);
        }
        prev = p;
      }
    }
  }
  const merged = new THREE.BufferGeometry();
  const P: number[] = [];
  const N: number[] = [];
  const idx: number[] = [];
  postsAt.forEach((p, i) => {
    const g = new THREE.BoxGeometry(0.1, 1.5, 0.1);
    g.translate(p.x, groundHeight(p.x, p.z) + 0.6, p.z);
    const base = i * 24;
    P.push(...(g.getAttribute("position").array as Float32Array));
    N.push(...(g.getAttribute("normal").array as Float32Array));
    for (const v of g.getIndex()!.array) idx.push(base + v);
    g.dispose();
  });
  merged.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(N), 3));
  merged.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
  merged.computeBoundingSphere();
  const w = new THREE.BufferGeometry();
  w.setAttribute("position", new THREE.BufferAttribute(new Float32Array(wire), 3));
  w.computeBoundingSphere();
  return { posts: merged, wire: w };
}

const FENCE_POST = 1.1; // metres
const RAILS = [0.45, 0.95];

/** Ordinary fences: wooden posts every 2.5 m and two rails between them, as one geometry. */
export function buildPostAndRail(barriers: Barrier[], groundHeight: (x: number, z: number) => number): THREE.BufferGeometry {
  const P: number[] = [];
  const N: number[] = [];
  const idx: number[] = [];
  const add = (g: THREE.BufferGeometry) => {
    const base = P.length / 3;
    P.push(...(g.getAttribute("position").array as Float32Array));
    N.push(...(g.getAttribute("normal").array as Float32Array));
    for (const v of g.getIndex()!.array) idx.push(base + v);
    g.dispose();
  };
  for (const b of barriers) {
    if (b.kind !== "fence") continue;
    let prev: { x: number; z: number; y: number } | undefined;
    for (let i = 0; i + 3 < b.points.length; i += 2) {
      const x0 = b.points[i], z0 = b.points[i + 1], x1 = b.points[i + 2], z1 = b.points[i + 3];
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / POST_GAP));
      for (let k = i === 0 ? 0 : 1; k <= n; k++) {
        const x = x0 + ((x1 - x0) * k) / n, z = z0 + ((z1 - z0) * k) / n;
        const y = groundHeight(x, z);
        const post = new THREE.BoxGeometry(0.09, FENCE_POST + 0.2, 0.09);
        post.translate(x, y + (FENCE_POST - 0.2) / 2, z);
        add(post);
        if (prev) {
          const len = Math.hypot(x - prev.x, z - prev.z);
          const yaw = Math.atan2(-(z - prev.z), x - prev.x);
          const pitch = Math.atan2(y - prev.y, len);
          for (const h of RAILS) {
            const rail = new THREE.BoxGeometry(len, 0.09, 0.04);
            rail.rotateZ(pitch);
            rail.rotateY(yaw);
            rail.translate((x + prev.x) / 2, (y + prev.y) / 2 + h, (z + prev.z) / 2);
            add(rail);
          }
        }
        prev = { x, z, y };
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(N), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
  g.computeBoundingSphere();
  return g;
}

// every road and path (a fence never crosses one: where the map has it so, there's a gate or a stile)
const OPEN_FOR = new Set([
  "motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "service", "track",
  "footway", "path", "steps", "cycleway", "bridleway", "pedestrian", "runway", "taxiway",
]);
const GAP_MARGIN = 0.6; // metres either side of the road the gap runs to
const CROSSING = Math.cos((25 * Math.PI) / 180); // more than 25 degrees off the road's line counts as crossing it

/**
 * Walls, fences and hedges with a gap wherever they cross a road you can drive (a gateway, where the map
 * draws the line straight across): never blocking a road. One running alongside a road is left whole.
 */
/** A grid cell's key: a number (a string made for every half-metre along every wall was most of laying them out). */
export const cellKey = (cx: number, cz: number) => (cx + 1048576) * 2097152 + (cz + 1048576);

export function openAtRoads(
  barriers: Barrier[],
  roads: { kind: string; width: number; points: number[] }[],
  /** Areas no wall or fence may stand in at all (an airfield's aprons), as flat x, z outlines. */
  clearAreas: number[][] = [],
): Barrier[] {
  const one = finish(roadOpenerJob(roads, clearAreas));
  const out: Barrier[] = [];
  for (const b of barriers) one(b, out);
  return out;
}

/** openAtRoads one barrier at a time (the roads' cells made once): its pieces added to `out`, in order. The
 * layout runs it over a county's barriers a slice a frame. */
export const roadOpener = (...of: Parameters<typeof roadOpenerJob>) => finish(roadOpenerJob(...of));

/** roadOpener, the roads filed a few at a time (slices.ts). */
export function* roadOpenerJob(
  roads: { kind: string; width: number; points: number[] }[],
  clearAreas: number[][] = [],
): Job<(b: Barrier, out: Barrier[]) => void> {
  const inArea = (areas: number[][], x: number, z: number) =>
    areas.some((p) => {
      let inside = false;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) inside = !inside;
      }
      return inside;
    });
  const CELL = 32;
  type Seg = { ax: number; az: number; ux: number; uz: number; len: number; half: number };
  const cells = new Map<number, Seg[]>();
  let filed = 0;
  for (const r of roads) {
    if (++filed % 100 === 0) yield;
    if (!OPEN_FOR.has(r.kind)) continue;
    for (let i = 0; i + 3 < r.points.length; i += 2) {
      const ax = r.points[i], az = r.points[i + 1], bx = r.points[i + 2], bz = r.points[i + 3];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.01) continue;
      const seg = { ax, az, ux: (bx - ax) / len, uz: (bz - az) / len, len, half: r.width / 2 + GAP_MARGIN };
      const x0 = Math.floor((Math.min(ax, bx) - seg.half) / CELL), x1 = Math.floor((Math.max(ax, bx) + seg.half) / CELL);
      const z0 = Math.floor((Math.min(az, bz) - seg.half) / CELL), z1 = Math.floor((Math.max(az, bz) + seg.half) / CELL);
      for (let x = x0; x <= x1; x++)
        for (let z = z0; z <= z1; z++) {
          const key = cellKey(x, z);
          const list = cells.get(key);
          if (list) list.push(seg);
          else cells.set(key, [seg]);
        }
    }
  }
  // is (x, z), on a line heading (dx, dz), where it crosses a road?
  const crossing = (x: number, z: number, dx: number, dz: number) =>
    (cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []).some((s) => {
      const t = Math.max(0, Math.min(s.len, (x - s.ax) * s.ux + (z - s.az) * s.uz));
      const d = Math.hypot(s.ax + s.ux * t - x, s.az + s.uz * t - z);
      if (d > s.half) return false;
      if (d <= s.half - GAP_MARGIN) return true; // in the carriageway itself: never, whatever its angle
      return Math.abs(dx * s.ux + dz * s.uz) < CROSSING; // at the verge: only where it crosses, not alongside
    });
  // (a wall nowhere near a road's cells or a clear area can't be cut: passed on as it is, not sampled)
  const areaBoxes = clearAreas.map((a) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < a.length; i += 2) (x0 = Math.min(x0, a[i])), (x1 = Math.max(x1, a[i])), (z0 = Math.min(z0, a[i + 1])), (z1 = Math.max(z1, a[i + 1]));
    return [x0, z0, x1, z1];
  });
  /** Whether a wall comes near any road, and the clear areas it comes near. */
  const nearTo = (p: number[]): { areas: number[][]; road: boolean } => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) (x0 = Math.min(x0, p[i])), (x1 = Math.max(x1, p[i])), (z0 = Math.min(z0, p[i + 1])), (z1 = Math.max(z1, p[i + 1]));
    const areas = clearAreas.filter((_, k) => {
      const [a0, b0, a1, b1] = areaBoxes[k];
      return x0 <= a1 && x1 >= a0 && z0 <= b1 && z1 >= b0;
    });
    for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++) for (let z = Math.floor(z0 / CELL); z <= Math.floor(z1 / CELL); z++) if (cells.has(cellKey(x, z))) return { areas, road: true };
    return { areas, road: false };
  };
  return (b: Barrier, out: Barrier[]) => {
    const p = b.points;
    // (the areas near it alone: every apron of the map, tried every half-metre of every wall by a road, took seconds)
    const { areas, road } = nearTo(p);
    if (!road && !areas.length) {
      out.push(b);
      return;
    }
    const runs: number[][] = [];
    let run: number[] = [];
    let last: [number, number] | undefined; // the last open sample, to close a run on
    let anyCut = false;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.01) continue;
      const dx = (bx - ax) / len, dz = (bz - az) / len;
      const steps = Math.max(1, Math.ceil(len / 0.5));
      for (let k = i === 0 ? 0 : 1; k <= steps; k++) {
        const x = ax + (bx - ax) * (k / steps), z = az + (bz - az) * (k / steps);
        if (crossing(x, z, dx, dz) || inArea(areas, x, z)) {
          anyCut = true;
          // the road: close the run at the last open point
          if (run.length && last && (run[run.length - 2] !== last[0] || run[run.length - 1] !== last[1])) run.push(last[0], last[1]);
          if (run.length >= 4) runs.push(run);
          run = [];
          last = undefined;
          continue;
        }
        // open ground: a run starts here, and keeps the line's own corners
        if (!run.length || k === steps) run.push(x, z);
        last = [x, z];
      }
    }
    if (run.length && last && (run[run.length - 2] !== last[0] || run[run.length - 1] !== last[1])) run.push(last[0], last[1]);
    if (run.length >= 4) runs.push(run);
    if (!anyCut) out.push(b);
    else runs.forEach((pts, k) => out.push({ ...b, id: `${b.id}~${k}`, points: pts }));
  };
}

const GATE = 4; // metres: a field gateway, wide enough for a car
const GATE_FROM = 12; // metres: a stretch at least this long gets a gate
const TWO_GATES = 150; // metres: and two once it's this long

/**
 * Gateways in walls, fences and hedges, so every enclosed space (a field, a yard) has a way in and out:
 * one in any stretch at least 12 m long, two in one over 150 m. A gate goes where the line comes nearest
 * a road or path (as a real field gate does), or failing that in the middle.
 */
export function addGates(barriers: Barrier[], roads: { kind: string; width: number; points: number[] }[]): Barrier[] {
  const one = finish(gateAdderJob(roads));
  const out: Barrier[] = [];
  for (const b of barriers) one(b, out);
  return out;
}

/** addGates one barrier at a time (the roads' points gridded once): its pieces added to `out`, in order. */
/** (The roads filed a few at a time: slices.ts.) */
export function* gateAdderJob(roads: { kind: string; width: number; points: number[] }[]): Job<(b: Barrier, out: Barrier[]) => void> {
  const roadPts: [number, number][] = [];
  for (const r of roads) if (OPEN_FOR.has(r.kind)) for (let i = 0; i + 1 < r.points.length; i += 2) roadPts.push([r.points[i], r.points[i + 1]]);
  const CELL = 64;
  const grid = new Map<number, [number, number][]>();
  let filed = 0;
  for (const p of roadPts) {
    if (++filed % 1000 === 0) yield;
    const key = cellKey(Math.floor(p[0] / CELL), Math.floor(p[1] / CELL));
    const list = grid.get(key);
    if (list) list.push(p);
    else grid.set(key, [p]);
  }
  const roadDist = (x: number, z: number) => {
    let best = Infinity;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
      const near = grid.get(cellKey(i, j)); // (gone through by number: asked of every field's edge, 2 m at a time)
      if (near) for (let k = 0; k < near.length; k++) best = Math.min(best, Math.hypot(near[k][0] - x, near[k][1] - z));
    }
    return best;
  };
  return (b: Barrier, out: Barrier[]) => {
    const p = b.points;
    const along = [0];
    for (let i = 2; i < p.length; i += 2) along.push(along[along.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
    const total = along[along.length - 1];
    if (total < GATE_FROM) {
      out.push(b);
      return;
    }
    // (asked in order along the line, mostly: carries on from where it was, not from the start each time)
    let from = 1;
    const at = (d: number): [number, number] => {
      let k = from > 1 && along[from - 1] < d ? from : 1;
      while (k < along.length - 1 && along[k] < d) k++;
      from = k;
      const t = (d - along[k - 1]) / (along[k] - along[k - 1] || 1);
      return [p[(k - 1) * 2] + (p[k * 2] - p[(k - 1) * 2]) * t, p[(k - 1) * 2 + 1] + (p[k * 2 + 1] - p[(k - 1) * 2 + 1]) * t];
    };
    // where to put the gates: the points nearest a road (sampled every 2 m), else evenly along
    const count = total >= TWO_GATES ? 2 : 1;
    const lo = GATE, hi = total - GATE;
    const centres: number[] = [];
    let best: { d: number; dist: number } | undefined;
    for (let d = lo; d <= hi; d += 2) {
      const [x, z] = at(d);
      const dist = roadDist(x, z);
      if (dist < 40 && (!best || dist < best.dist)) best = { d, dist };
    }
    if (best) centres.push(best.d);
    for (let k = 1; centres.length < count && k <= count; k++) {
      const d = (total * k) / (count + 1);
      if (centres.every((c) => Math.abs(c - d) > GATE * 3)) centres.push(d);
    }
    centres.sort((a, b2) => a - b2);
    // the pieces between the gates
    const cuts = centres.flatMap((c) => [Math.max(0, c - GATE / 2), Math.min(total, c + GATE / 2)]);
    const bounds = [0, ...cuts, total];
    let k = 0;
    for (let i = 0; i + 1 < bounds.length; i += 2) {
      const from = bounds[i], to = bounds[i + 1];
      if (to - from < 0.5) continue;
      const pts: number[] = [...at(from)];
      for (let v = 1; v < along.length - 1; v++) if (along[v] > from && along[v] < to) pts.push(p[v * 2], p[v * 2 + 1]);
      pts.push(...at(to));
      out.push({ ...b, id: `${b.id}^${k++}`, points: pts });
    }
  };
}
