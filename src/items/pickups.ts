import { type WalkGraph, draw } from "../npc/pedestrians";
import { SUBSTANCE_IDS, type SubstanceId } from "./substances";

export type Pickup = { id: SubstanceId; x: number; z: number; taken: boolean; /** Height of the floor it lies on, indoors. */ y?: number; indoors?: boolean };

const KINDS: SubstanceId[] = SUBSTANCE_IDS;

/** Packets left lying on the streets, one per chosen point of the network; the same seed gives the same spots. */
export function scatterPickups(graph: WalkGraph, count: number, seed: number): Pickup[] {
  return scatter(graph, count, seed, KINDS);
}

/** `count` things of the given kinds lying at points of the street network, chosen by `seed`. */
export function scatter<T>(graph: WalkGraph, count: number, seed: number, kinds: T[]): { id: T; x: number; z: number; taken: boolean }[] {
  const nodes = graph.streets.length ? graph.streets : [];
  const out: { id: T; x: number; z: number; taken: boolean }[] = [];
  if (nodes.length === 0) return out;
  let s = seed | 0;
  let r: number;
  for (let k = 0; k < count; k++) {
    [r, s] = draw(s);
    const n = nodes[Math.floor(r * nodes.length)];
    [r, s] = draw(s);
    out.push({ id: kinds[Math.floor(r * kinds.length)], x: graph.x(n), z: graph.z(n), taken: false });
  }
  return out;
}

/** Pick up every packet within `reach` of (x, z); returns what was picked up. */
export function collect(pickups: Pickup[], x: number, z: number, reach: number): SubstanceId[] {
  const got: SubstanceId[] = [];
  for (const p of pickups) {
    if (!p.taken && Math.hypot(p.x - x, p.z - z) <= reach) {
      p.taken = true;
      got.push(p.id);
    }
  }
  return got;
}

/**
 * Packets hidden inside buildings you can go into: each has a `chance` of one
 * or two lying on its ground floor (at `floorOf(b)`), well in from the walls.
 */
export function scatterIndoors(
  buildings: { id: number; points: number[]; door?: [number, number] }[],
  floorOf: (b: { id: number; points: number[] }) => number,
  chance: number,
  seed: number,
): Pickup[] {
  const out: Pickup[] = [];
  let s = seed | 0;
  let r: number;
  for (const b of buildings) {
    if (!b.door) continue;
    [r, s] = draw(s);
    if (r >= chance) continue;
    const n = b.points.length / 2;
    let cx = 0;
    let cz = 0;
    for (let i = 0; i < n; i++) {
      cx += b.points[i * 2] / n;
      cz += b.points[i * 2 + 1] / n;
    }
    [r, s] = draw(s);
    const many = r < 0.35 ? 2 : 1;
    for (let k = 0; k < many; k++) {
      // somewhere between the middle of the room and a corner, never against a wall
      [r, s] = draw(s);
      const c = Math.floor(r * n);
      [r, s] = draw(s);
      const t = 0.15 + r * 0.45;
      [r, s] = draw(s);
      // the floor's height, read again now and then: the ground under a far-off building is only rough
      // until you come near, and the packet should lie on the floor you'll find, not above or under it
      let floor = floorOf(b);
      let readAt = Date.now();
      out.push({
        id: KINDS[Math.floor(r * KINDS.length)],
        x: cx + (b.points[c * 2] - cx) * t,
        z: cz + (b.points[c * 2 + 1] - cz) * t,
        get y() {
          if (Date.now() - readAt > 2000) {
            floor = floorOf(b);
            readAt = Date.now();
          }
          return floor;
        },
        indoors: true,
        taken: false,
      });
    }
  }
  return out;
}
