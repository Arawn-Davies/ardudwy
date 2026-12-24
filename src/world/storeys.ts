import type { Wall } from "./fitout";
import { type Building, gardenEntrance, rectangleOf, roofOf } from "./buildings";

/**
 * Floors and stairs inside a building, shared by the windows outside and the
 * rooms inside so they line up: one ground-floor level for the whole
 * building, a storey per row of windows, and a straight flight of stairs
 * between them along a side wall.
 */

export const STOREY = 2.7; // metres floor to floor
const SILL = 0.9; // window sill above its floor
const WINDOW_H = 1.2;
const STEP_UP = 0.6; // metres you can step up onto a floor
const STAIR_WIDTH = 0.9;
const STAIR_RUN = 3.6; // metres the flight runs along the wall
const MIN_RUN = 2.4;
const WALL_GAP = 0.25; // metres between the stairs and the wall lining
const END_GAP = 0.6; // metres between the foot of the stairs and the end wall
const DOOR_CLEAR = 1.6;

/** Ground floor level: the highest ground under the building, so no slope shows through. */
export function floorLevel(b: Building, groundHeight: (x: number, z: number) => number): number {
  // (decided once, where it's measured from its floor: the same in both games, whatever ground they read)
  if (b.floor !== undefined) return b.floor + 0.03;
  const n = b.points.length / 2;
  let high = b.base;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < n; i++) {
    high = Math.max(high, groundHeight(b.points[i * 2], b.points[i * 2 + 1]));
    cx += b.points[i * 2] / n;
    cz += b.points[i * 2 + 1] / n;
  }
  return Math.max(high, groundHeight(cx, cz)) + 0.03;
}

/** The highest a door stands above the street: a flight of 12 steps (facades.ts doorSteps). */
export const MAX_FLIGHT = 2.4;

/** The least a building you go into stands over its floor, to its top: a room's height of wall, and a roof. */
const ROOM_HEIGHT = 2.6;

/**
 * `b` with its height measured up from its floor, not its lowest ground: on a slope its floor is at its highest
 * ground (floorLevel), and a height measured from its base left its uphill wall half buried and its rooms with no
 * headroom (half the buildings with doors had under 2.3 m). Raised by its floor's height over its base; its base,
 * and so its walls' foot, stays where it is, the downhill side showing the extra storey a house on a slope has.
 */
export function buildingOnFloor<B extends Building>(b: B, groundHeight: (x: number, z: number) => number, doorTopAt?: (x: number, z: number) => number): B {
  // its highest ground, but no more than a flight of steps above the street at its door, and no higher than
  // `doorTopAt` allows there (the steps that fit before the road, over the road's edge: a flight running out across
  // the road blocked it). On a steep plot the ground behind rises above its floor, as a house's back wall holds back
  // the hill.
  const street = b.door ? Math.max(b.base, groundHeight(b.door[0], b.door[1])) : Infinity;
  const most = b.door && doorTopAt ? doorTopAt(b.door[0], b.door[1]) : Infinity;
  const floor = Math.min(floorLevel(b, groundHeight) - 0.03, street + MAX_FLIGHT, most);
  const lift = Math.max(0, floor - b.base);
  // (one you go in by is a room's height over its floor at least, however short it's mapped: 2.6 m to its top)
  const top = Math.max(b.top + lift, b.door ? floor + ROOM_HEIGHT : -Infinity);
  return { ...b, top, floor };
}

/** How many window rows (storeys) fit below the eaves above floor level `floor0`. */
export function storeyCount(b: Building, floor0: number): number {
  const { eaves } = roofOf(b);
  return Math.max(1, Math.floor((eaves - 0.3 - WINDOW_H - SILL - floor0) / STOREY + 1e-9) + 1);
}

/** A straight flight: foot centred at (x, z), climbing `run` metres along (ux, uz), `width` across (vx, vz). */
export type Stairs = { x: number; z: number; ux: number; uz: number; vx: number; vz: number; run: number; width: number };
/** (`walls`: the ones between its rooms, once they're built: interiors.ts) */
export type Plan = { floor0: number; storeys: number; stairs?: Stairs; walls?: Wall[] };

function insidePoly(pts: number[], x: number, z: number): boolean {
  let c = false;
  const n = pts.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[i * 2], zi = pts[i * 2 + 1], xj = pts[j * 2], zj = pts[j * 2 + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/** The floors and stairs of `b`. */
export function planOf(b: Building, groundHeight: (x: number, z: number) => number): Plan {
  const floor0 = floorLevel(b, groundHeight);
  const storeys = storeyCount(b, floor0);
  if (storeys < 2) return { floor0, storeys };
  const n = b.points.length / 2;
  const px = (i: number) => b.points[(i % n) * 2];
  const pz = (i: number) => b.points[(i % n) * 2 + 1];
  let area = 0;
  for (let i = 0; i < n; i++) area += px(i) * pz(i + 1) - px(i + 1) * pz(i);
  const r = rectangleOf(px, pz, n, area / 2);
  const run = Math.min(STAIR_RUN, r.a1 - r.a0 - 2 * END_GAP - 1.0);
  if (run < MIN_RUN || r.b1 - r.b0 < STAIR_WIDTH + 2.2) return { floor0, storeys: 1 };
  const [ux, , uz] = r.u;
  const [vx, , vz] = r.v;
  const off = WALL_GAP + 0.15 + STAIR_WIDTH / 2;
  // try each side wall, each end: the first that fits and keeps clear of the door
  for (const bb of [r.b1 - off, r.b0 + off]) {
    for (const [a, dir] of [
      [r.a0 + END_GAP, 1],
      [r.a1 - END_GAP, -1],
    ] as const) {
      const [x, , z] = r.at(a, bb, 0);
      const s: Stairs = { x, z, ux: ux * dir, uz: uz * dir, vx, vz, run, width: STAIR_WIDTH };
      const corners: [number, number][] = [];
      for (const t of [0, run]) for (const w of [-1, 1]) corners.push([x + s.ux * t + vx * w * (STAIR_WIDTH / 2), z + s.uz * t + vz * w * (STAIR_WIDTH / 2)]);
      if (!corners.every(([cx, cz]) => insidePoly(b.points, cx, cz))) continue;
      if (b.door) {
        const near = [0, run / 2, run].some((t) => Math.hypot(x + s.ux * t - b.door![0], z + s.uz * t - b.door![1]) < DOOR_CLEAR);
        const rear = gardenEntrance(b)?.door;
        if (near || (rear && [0,run/2,run].some(t => Math.hypot(x+s.ux*t-rear[0],z+s.uz*t-rear[1])<DOOR_CLEAR))) continue;
      }
      return { floor0, storeys, stairs: s };
    }
  }
  return { floor0, storeys: 1 };
}

/** Where along and across the stairs (x, z) is, or undefined if it is not over them. */
export function onStairs(s: Stairs, x: number, z: number): number | undefined {
  const along = (x - s.x) * s.ux + (z - s.z) * s.uz;
  const across = (x - s.x) * s.vx + (z - s.z) * s.vz;
  if (along < 0 || along > s.run || Math.abs(across) > s.width / 2) return undefined;
  return along / s.run;
}

/** The floor under you at (x, z), standing at height `y`: a storey, or a step of the stairs. */
export function floorUnder(p: Plan, x: number, z: number, y: number): number {
  const levels: number[] = [];
  const t = p.stairs ? onStairs(p.stairs, x, z) : undefined;
  if (t !== undefined) for (let k = 0; k < p.storeys - 1; k++) levels.push(p.floor0 + (k + t) * STOREY);
  else for (let k = 0; k < p.storeys; k++) levels.push(p.floor0 + k * STOREY);
  let best = levels[0];
  for (const l of levels) if (l <= y + STEP_UP && l > best) best = l;
  return best;
}
