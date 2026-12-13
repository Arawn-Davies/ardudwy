import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Bridges (Pont Briwet over the Dwyryd, and any other road or railway the map marks as a bridge): a deck
 * running straight from the ground at one end to the ground at the other, never lower than a few metres
 * above the sea, so roads, cars, walkers and trains are carried over what the bridge crosses.
 */

export type BridgeLine = { points: number[]; width: number };
type Segment = { ax: number; az: number; bx: number; bz: number; ya: number; yb: number; half: number };
export type Bridges = { segments: Segment[]; cells: Map<string, Segment[]>; cell: number };

const CLEARANCE = 3; // metres above the sea, at least
const CELL = 64;

export function buildBridges(lines: BridgeLine[], ground: (x: number, z: number) => number, seaLevel: number): Bridges {
  const segments: Segment[] = [];
  for (const { points: p, width } of lines) {
    if (p.length < 4) continue;
    const along = [0];
    for (let i = 2; i < p.length; i += 2) along.push(along[along.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
    const total = along[along.length - 1] || 1;
    const y0 = ground(p[0], p[1]);
    const y1 = ground(p[p.length - 2], p[p.length - 1]);
    const deck = (d: number) => Math.max(seaLevel + CLEARANCE, y0 + ((y1 - y0) * d) / total);
    for (let i = 0; i + 3 < p.length; i += 2) {
      const k = i / 2;
      segments.push({ ax: p[i], az: p[i + 1], bx: p[i + 2], bz: p[i + 3], ya: deck(along[k]), yb: deck(along[k + 1]), half: width / 2 });
    }
  }
  const cells = new Map<string, Segment[]>();
  for (const s of segments) {
    const x0 = Math.floor((Math.min(s.ax, s.bx) - s.half) / CELL), x1 = Math.floor((Math.max(s.ax, s.bx) + s.half) / CELL);
    const z0 = Math.floor((Math.min(s.az, s.bz) - s.half) / CELL), z1 = Math.floor((Math.max(s.az, s.bz) + s.half) / CELL);
    for (let i = x0; i <= x1; i++)
      for (let j = z0; j <= z1; j++) {
        const key = `${i}_${j}`;
        const list = cells.get(key);
        if (list) list.push(s);
        else cells.set(key, [s]);
      }
  }
  return { segments, cells, cell: CELL };
}

/** The deck's height at (x, z), or undefined off every bridge. */
export function deckAt(b: Bridges, x: number, z: number): number | undefined {
  const list = b.cells.get(`${Math.floor(x / b.cell)}_${Math.floor(z / b.cell)}`);
  if (!list) return undefined;
  let best: number | undefined;
  let bestD = Infinity;
  for (const s of list) {
    const dx = s.bx - s.ax, dz = s.bz - s.az;
    const len2 = dx * dx + dz * dz || 1;
    const t = Math.min(1, Math.max(0, ((x - s.ax) * dx + (z - s.az) * dz) / len2));
    const d = Math.hypot(s.ax + dx * t - x, s.az + dz * t - z);
    if (d <= s.half && d < bestD) {
      bestD = d;
      best = s.ya + (s.yb - s.ya) * t;
    }
  }
  return best;
}

const SLAB = 0.9; // metres thick, under the deck
const PIER_EVERY = 25;
const PIER = 1.4; // metres square

/** The bridges' structure: a slab under each deck and piers down to the ground, as one geometry. */
export function bridgeGeometry(b: Bridges, ground: (x: number, z: number) => number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const s of b.segments) {
    const dx = s.bx - s.ax, dz = s.bz - s.az;
    const len = Math.hypot(dx, dz);
    if (len < 0.1) continue;
    const angle = Math.atan2(-dz, dx);
    // the slab, a little short of the deck's top so the road shows on it
    const top = (s.ya + s.yb) / 2 - 0.05;
    const slab = new THREE.BoxGeometry(len + 0.2, SLAB, s.half * 2);
    slab.rotateY(angle);
    slab.translate((s.ax + s.bx) / 2, top - SLAB / 2, (s.az + s.bz) / 2);
    parts.push(slab);
    for (let d = PIER_EVERY / 2; d < len; d += PIER_EVERY) {
      const x = s.ax + (dx * d) / len, z = s.az + (dz * d) / len;
      const deck = s.ya + ((s.yb - s.ya) * d) / len - 0.05 - SLAB;
      const foot = ground(x, z) - 1;
      if (deck - foot < 1.5) continue; // the deck is barely off the ground here
      const pier = new THREE.BoxGeometry(PIER, deck - foot, PIER);
      pier.translate(x, (deck + foot) / 2, z);
      parts.push(pier);
    }
  }
  const out = parts.length ? mergeGeometries(parts.map((p) => p.toNonIndexed())) : new THREE.BufferGeometry();
  for (const p of parts) p.dispose();
  return out;
}
