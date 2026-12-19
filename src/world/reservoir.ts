import type { Road } from "./roads";
import { region } from "../region/active";

/**
 * A private reservoir: the water and a strip round it are private land that
 * no one else (walkers, police, traffic) ever goes on. You hold the key to
 * its gate: unlock it, open it, go through, shut it and lock it behind you.
 * The boundary can only be crossed through the open gate.
 */

export type Pt = { x: number; z: number };

function inside(pts: number[], x: number, z: number): boolean {
  let c = false;
  const n = pts.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[i * 2], zi = pts[i * 2 + 1], xj = pts[j * 2], zj = pts[j * 2 + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

function distToLine(pts: number[], x: number, z: number, closed: boolean): number {
  let best = Infinity;
  const n = pts.length / 2;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const j = (i + 1) % n;
    const ax = pts[i * 2], az = pts[i * 2 + 1], bx = pts[j * 2], bz = pts[j * 2 + 1];
    const ex = bx - ax, ez = bz - az;
    const len2 = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len2));
    best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t));
  }
  return best;
}

/**
 * Whether a point is on the private land: in the water or within `margin`
 * metres of it, but never on or beside one of the public `lanes`.
 */
export function zoneTest(water: number[], lanes: Road[], margin: number): (x: number, z: number) => boolean {
  // only the lanes that come near the water can matter: the rest are dropped once, here (testing every public
  // road in the world on each step cost the Switch ten milliseconds a frame by the reservoir)
  const box = (pts: number[], pad: number) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      x0 = Math.min(x0, pts[i]);
      x1 = Math.max(x1, pts[i]);
      z0 = Math.min(z0, pts[i + 1]);
      z1 = Math.max(z1, pts[i + 1]);
    }
    return { x0: x0 - pad, z0: z0 - pad, x1: x1 + pad, z1: z1 + pad };
  };
  const w = box(water, margin);
  lanes = lanes.filter((l) => {
    const b = box(l.points, l.width / 2 + 1);
    return b.x1 >= w.x0 && b.x0 <= w.x1 && b.z1 >= w.z0 && b.z0 <= w.z1;
  });
  return (x, z) => {
    if (x < w.x0 || x > w.x1 || z < w.z0 || z > w.z1) return false;
    if (!inside(water, x, z) && distToLine(water, x, z, true) > margin) return false;
    return !lanes.some((l) => distToLine(l.points, x, z, false) < l.width / 2 + 1);
  };
}

export type Gate = { locked: boolean; open: boolean; /** Opened since it was unlocked: shut again, the next press locks it. */ used?: boolean };
export const newGate = (): Gate => ({ locked: true, open: false });

/** What pressing E at the gate will do next. */
export function gateHint(g: Gate): string {
  if (g.locked) return "E: unlock the gate (you have the key)";
  if (g.open) return "E: shut the gate";
  return g.used ? "E: lock the gate" : "E: open the gate";
}

/** Press E at the gate: unlock, open, shut, lock, in turn. Returns what happened. */
export function operateGate(g: Gate): string {
  if (g.locked) {
    g.locked = false;
    g.used = false;
    return "You unlock the gate.";
  }
  if (g.open) {
    g.open = false;
    return "You shut the gate. E again to lock it.";
  }
  if (g.used) {
    g.locked = true;
    g.used = false;
    return "You lock the gate.";
  }
  g.open = true;
  g.used = true;
  return "You open the gate.";
}

const GATE_REACH = 4; // metres from the gate that count as going through it

/** Whether a mover may go from `from` to `to`: freely on either side, across the boundary only through the open gate. */
export function canCross(from: Pt, to: Pt, inZone: (x: number, z: number) => boolean, gate: Gate, at: Pt): boolean {
  if (inZone(from.x, from.z) === inZone(to.x, to.z)) return true;
  return gate.open && Math.min(Math.hypot(from.x - at.x, from.z - at.z), Math.hypot(to.x - at.x, to.z - at.z)) <= GATE_REACH;
}

/** The roads and paths with every stretch on the private land cut out (a road split where it crosses becomes two). */
export function roadsOutside(roads: Road[], inZone: (x: number, z: number) => boolean): Road[] {
  const out: Road[] = [];
  for (const r of roads) {
    let run: number[] = [];
    let part = 0;
    const flush = () => {
      if (run.length >= 4) out.push({ ...r, id: part === 0 && run.length === r.points.length ? r.id : `${r.id}~${part}`, points: run });
      if (run.length) part++;
      run = [];
    };
    for (let i = 0; i < r.points.length; i += 2) {
      const x = r.points[i], z = r.points[i + 1];
      if (inZone(x, z)) flush();
      else run.push(x, z);
    }
    flush();
  }
  return out;
}

/** The gate in the private water's boundary wall, where the access track meets it, and half the gateway's width
 * (the region's; at the origin, never reached, if it has none). */
export const RESERVOIR_GATE = region().privateZones?.[0]?.gate ?? { x: 0, z: 0 };
export const GATEWAY_HALF = region().privateZones?.[0]?.gatewayHalf ?? 1.9;

/** A wall or fence line with the stretch within `half` metres of `at` taken out: the pieces left. */
export function cutGateway(points: number[], at: Pt, half: number): number[][] {
  const out: number[][] = [];
  let cur: number[] = [points[0], points[1]];
  const inside = (x: number, z: number) => Math.hypot(x - at.x, z - at.z) < half;
  if (inside(points[0], points[1])) cur = [];
  for (let i = 0; i + 3 < points.length; i += 2) {
    const ax = points[i], az = points[i + 1], bx = points[i + 2], bz = points[i + 3];
    const dx = bx - ax, dz = bz - az;
    // where the segment crosses the circle: |a + t d - at| = half
    const fx = ax - at.x, fz = az - at.z;
    const A = dx * dx + dz * dz, B = 2 * (fx * dx + fz * dz), C = fx * fx + fz * fz - half * half;
    const disc = B * B - 4 * A * C;
    const cuts: number[] = [];
    if (A > 0 && disc > 0) {
      const r = Math.sqrt(disc);
      for (const t of [(-B - r) / (2 * A), (-B + r) / (2 * A)]) if (t > 0 && t < 1) cuts.push(t);
    }
    for (const t of cuts) {
      const x = ax + dx * t, z = az + dz * t;
      if (cur.length) {
        cur.push(x, z); // leaving the line at the gateway
        out.push(cur);
        cur = [];
      } else cur = [x, z]; // the line picks up again past it
    }
    if (cur.length) cur.push(bx, bz);
  }
  if (cur.length >= 4) out.push(cur);
  return out.filter((p) => p.length >= 4);
}
