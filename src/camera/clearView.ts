import { type ObstacleIndex, type Spans, eachNear } from "../world/obstacles";

/** How far short of the first thing in the way the camera stops, metres (along its line). */
export const CLEAR_GAP = 0.3;
/** How fast the camera goes back out once the way is clear, of its full reach a second (in is at once). */
export const EASE_OUT = 1.1; // (slow enough not to pump in and out as you pass posts and parked cars)
/** A footprint no wider than this both ways (a trunk, a lamp post) doesn't stop the camera: you see past it. */
const THIN = 0.7;
/**
 * A footprint with no span (a wall, a fence, a hedge: the bake has no heights for them) is taken as high as the
 * tallest of them, a hedge, over its ground, so the camera sees over them; with no ground to go by, all the way up.
 */
const BARRIER_TOP = 1.6;
/** The ground is sampled along the line this often, metres. */
const GROUND_STEP = 0.5;

type V3 = { x: number; y: number; z: number };

/** Vehicles nearer you than this, across and along, are looked for in the camera's way, metres. */
export const CAMERA_NEAR = 60;
/** The vehicles' blocks, as drawn (a car; a coach or bus, 11.5 by 2.5 by 3.2; a train's car, 23 m and its roof at 3.7). */
export const CAR_BOX = { halfW: 1.0, halfL: 2.4, height: 1.75 }; // (the SUV's, the larger kind: 4.6 m long)
export const COACH_BOX = { halfW: 1.25, halfL: 5.75, height: 3.2 };
export const TRAIN_BOX = { halfW: 1.4, halfL: 11.5, height: 3.7 };

/**
 * A block standing on the ground at (x, y, z), turned to `heading` as a mesh's rotation.y: `halfW` across
 * (its local x), `halfL` along (its local z), `height` up from y. A vehicle, or the carriage you sit in.
 */
export type Box = { x: number; y: number; z: number; heading: number; halfW: number; halfL: number; height: number };

/** What can be in the camera's way; each part optional (a caller passes what it has). */
export type Probe = {
  /** The world's solids, with their spans (a footprint with none is solid all the way up). */
  solids?: { index: ObstacleIndex; spans: Spans };
  /** The ground's height. */
  ground?: (x: number, z: number) => number;
  /** Vehicles about (one you're in, the pivot inside it, is passed over). */
  boxes?: Box[];
  /** The room you're in: its walls (flattened x, z corners) and its ceiling; the camera stays in it. */
  room?: { points: number[]; ceiling: number };
  /** The carriage you ride in: the camera stays in it. */
  inside?: Box;
};

/** Where along a 2D segment (a→b, 0..1) it crosses the edge p→q, or undefined. */
function cross(ax: number, az: number, bx: number, bz: number, px: number, pz: number, qx: number, qz: number): number | undefined {
  const rx = bx - ax, rz = bz - az, sx = qx - px, sz = qz - pz;
  const d = rx * sz - rz * sx;
  if (Math.abs(d) < 1e-12) return undefined;
  const t = ((px - ax) * sz - (pz - az) * sx) / d;
  const u = ((px - ax) * rz - (pz - az) * rx) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : undefined;
}

function insidePoly(x: number, z: number, f: number[]): boolean {
  let inside = false;
  for (let i = 0, j = f.length - 2; i < f.length; j = i, i += 2) {
    const zi = f[i + 1], zj = f[j + 1];
    if (zi > z !== zj > z && x < ((f[j] - f[i]) * (z - zi)) / (zj - zi) + f[i]) inside = !inside;
  }
  return inside;
}

/** The first t (0..1) at which the line enters the footprint's block, or Infinity. */
function hitFootprint(a: V3, b: V3, f: number[], bottom: number, top: number): number {
  const ts: number[] = [];
  for (let i = 0, j = f.length - 2; i < f.length; j = i, i += 2) {
    const t = cross(a.x, a.z, b.x, b.z, f[j], f[j + 1], f[i], f[i + 1]);
    if (t !== undefined) ts.push(t);
  }
  const startIn = insidePoly(a.x, a.z, f);
  if (!ts.length && !startIn) return Infinity;
  ts.sort((p, q) => p - q);
  const edges = startIn ? [0, ...ts] : ts;
  if (edges.length % 2) edges.push(1);
  const dy = b.y - a.y;
  for (let k = 0; k < edges.length; k += 2) {
    // (in the footprint from edges[k] to edges[k+1]: where is the line between bottom and top?)
    let lo = edges[k], hi = edges[k + 1];
    if (Math.abs(dy) < 1e-9) {
      if (a.y < bottom || a.y > top) continue;
    } else {
      const t0 = (bottom - a.y) / dy, t1 = (top - a.y) / dy;
      lo = Math.max(lo, Math.min(t0, t1));
      hi = Math.min(hi, Math.max(t0, t1));
    }
    if (lo <= hi) return lo;
  }
  return Infinity;
}

/** The line a→b in a box's own frame. */
function toBox(box: Box, p: V3): V3 {
  const c = Math.cos(box.heading), s = Math.sin(box.heading);
  const dx = p.x - box.x, dz = p.z - box.z;
  return { x: dx * c - dz * s, y: p.y - box.y, z: dx * s + dz * c };
}

/** Where the line a→b enters and leaves a box (slab test), as t; undefined if it misses. */
function slabs(box: Box, a: V3, b: V3): [number, number] | undefined {
  const p = toBox(box, a), q = toBox(box, b);
  let enter = -Infinity, leave = Infinity;
  for (const [p0, p1, lo, hi] of [[p.x, q.x, -box.halfW, box.halfW], [p.y, q.y, 0, box.height], [p.z, q.z, -box.halfL, box.halfL]]) {
    const d = p1 - p0;
    if (Math.abs(d) < 1e-12) {
      if (p0 < lo || p0 > hi) return undefined;
      continue;
    }
    const t0 = (lo - p0) / d, t1 = (hi - p0) / d;
    enter = Math.max(enter, Math.min(t0, t1));
    leave = Math.min(leave, Math.max(t0, t1));
  }
  return enter <= leave ? [enter, leave] : undefined;
}

/**
 * How far out the camera can go along the line from `pivot` (your head, the vehicle) to where it `wanted` to
 * be, as a share of it (0..1): 0.3 m short of the first thing in the way, all the way if nothing is.
 */
export function clearView(pivot: V3, wanted: V3, probe: Probe): number {
  const len = Math.hypot(wanted.x - pivot.x, wanted.y - pivot.y, wanted.z - pivot.z);
  if (len < 1e-6) return 1;
  let first = Infinity;
  const at = (t: number) => ({ x: pivot.x + (wanted.x - pivot.x) * t, y: pivot.y + (wanted.y - pivot.y) * t, z: pivot.z + (wanted.z - pivot.z) * t });

  if (probe.solids) {
    const { index, spans } = probe.solids;
    eachNear(index, Math.min(pivot.x, wanted.x), Math.min(pivot.z, wanted.z), Math.max(pivot.x, wanted.x), Math.max(pivot.z, wanted.z), new Set(), (f) => {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < f.length; i += 2) {
        x0 = Math.min(x0, f[i]); x1 = Math.max(x1, f[i]);
        z0 = Math.min(z0, f[i + 1]); z1 = Math.max(z1, f[i + 1]);
      }
      if (x1 - x0 <= THIN && z1 - z0 <= THIN) return;
      const s = spans.get(f);
      const top = s ? s.top : probe.ground ? probe.ground((x0 + x1) / 2, (z0 + z1) / 2) + BARRIER_TOP : Infinity;
      first = Math.min(first, hitFootprint(pivot, wanted, f, s ? s.bottom : -Infinity, top));
    });
  }

  if (probe.ground) {
    const n = Math.max(2, Math.ceil(len / GROUND_STEP));
    for (let k = 1; k <= n && k / n < first; k++) {
      const p = at(k / n);
      if (p.y < probe.ground(p.x, p.z)) {
        first = Math.min(first, (k - 1) / n);
        break;
      }
    }
  }

  for (const box of probe.boxes ?? []) {
    const s = slabs(box, pivot, wanted);
    if (s && s[0] > 0 && s[0] <= 1) first = Math.min(first, s[0]); // (one you're in, entered before 0, isn't in the way)
  }

  if (probe.room) {
    const f = probe.room.points;
    for (let i = 0, j = f.length - 2; i < f.length; j = i, i += 2) {
      const t = cross(pivot.x, pivot.z, wanted.x, wanted.z, f[j], f[j + 1], f[i], f[i + 1]);
      if (t !== undefined && t > 0) first = Math.min(first, t);
    }
    const dy = wanted.y - pivot.y;
    if (dy > 0 && wanted.y > probe.room.ceiling) first = Math.min(first, Math.max(0, (probe.room.ceiling - pivot.y) / dy));
  }

  if (probe.inside) {
    const s = slabs(probe.inside, pivot, wanted);
    if (!s) first = 0;
    else if (s[1] < 1) first = Math.min(first, Math.max(0, s[1]));
  }

  if (first === Infinity || first >= 1) return 1;
  return Math.max(0, (first * len - CLEAR_GAP) / len);
}

/** The camera's reach eased: in at once, back out at EASE_OUT a second. */
export function easeReach(now: number, target: number, dt: number): number {
  return target <= now ? target : Math.min(target, now + EASE_OUT * dt);
}
