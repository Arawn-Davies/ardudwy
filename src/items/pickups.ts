import { draw } from "../npc/pedestrians";
import { SUBSTANCE_IDS, type SubstanceId } from "./substances";

export type Pickup = { id: SubstanceId; x: number; z: number; taken: boolean; /** Height of the floor it lies on, indoors. */ y?: number; indoors?: boolean };

const KINDS: SubstanceId[] = SUBSTANCE_IDS;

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

/** A seed from `seed` and something's own name (a road's id, a building's): its own random stream. */
function seedOf(seed: number, name: string): number {
  let h = seed >>> 0;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 2654435761) >>> 0;
  return h | 0 || 1;
}

/** The streets loot lies on: the walk network's town streets and paths (as scatter's `graph.streets`). */
const LOOT_STREETS = new Set(["residential", "living_street", "pedestrian", "footway", "steps", "service"]);

/** Loot a street point (450 packets, 160 lots of cash, 90 weapon crates over Ardudwy's 91,657 street points, as
 * when they were scattered over the whole map). */
export const LOOT_PER_POINT = { pickups: 450 / 91657, cash: 160 / 91657, weapons: 90 / 91657 };

type Keyed = { key: string };

/**
 * What lies on each road, by the road itself (its id seeds it): a road's the same whichever others are held, so a
 * sector come or gone moves none; at its points, about LOOT_PER_POINT of each a point. `weaponKinds` the crates'.
 */
export function lootByRoad<W>(
  roads: { id?: string; kind: string; width?: number; points: number[] }[],
  seed: number,
  weaponKinds: W[] = [],
): { pickups: (Pickup & Keyed)[]; cash: ({ x: number; z: number; amount: number; taken: boolean } & Keyed)[]; weapons: ({ id: W; x: number; z: number; taken: boolean } & Keyed)[] } {
  const out = { pickups: [] as (Pickup & Keyed)[], cash: [] as ({ x: number; z: number; amount: number; taken: boolean } & Keyed)[], weapons: [] as ({ id: W; x: number; z: number; taken: boolean } & Keyed)[] };
  for (const road of roads) {
    if (!LOOT_STREETS.has(road.kind)) continue;
    const id = road.id ?? `${road.points[0]},${road.points[1]}`;
    let s = seedOf(seed, id);
    let r: number;
    const n = road.points.length / 2;
    for (let k = 0; k < n; k++) {
      const x = road.points[k * 2], z = road.points[k * 2 + 1];
      [r, s] = draw(s);
      if (r < LOOT_PER_POINT.pickups) {
        [r, s] = draw(s);
        out.pickups.push({ id: KINDS[Math.floor(r * KINDS.length)], x, z, taken: false, key: `${id}#p${k}` });
      }
      [r, s] = draw(s);
      if (r < LOOT_PER_POINT.cash) {
        [r, s] = draw(s);
        out.cash.push({ x: x + 0.6, z: z + 0.6, amount: Math.max(1, Math.min(100, Math.round(1 + 99 * r ** 3))), taken: false, key: `${id}#c${k}` });
      }
      [r, s] = draw(s);
      if (r < LOOT_PER_POINT.weapons && weaponKinds.length) {
        [r, s] = draw(s);
        out.weapons.push({ id: weaponKinds[Math.floor(r * weaponKinds.length)], x, z, taken: false, key: `${id}#w${k}` });
      }
    }
  }
  return out;
}

/** scatterIndoors, a building's packets by the building itself (its id seeds them): the same whichever others are
 * held. Keyed "b:<id>.<k>". */
export function indoorsByBuilding(
  buildings: { id: number; points: number[]; door?: [number, number] }[],
  floorOf: (b: { id: number; points: number[] }) => number,
  chance: number,
  seed: number,
): (Pickup & Keyed)[] {
  const out: (Pickup & Keyed)[] = [];
  for (const b of buildings) {
    const mine = scatterIndoors([b], floorOf, chance, seedOf(seed, String(b.id)));
    mine.forEach((p, k) => out.push(Object.assign(p, { key: `b:${b.id}.${k}` })));
  }
  return out;
}
