import { lineSolids, postSolid } from "./solids";
import { smallRing } from "./barriers";
import { onRoad, roadIndexJob } from "./roadIndex";
import { streetLightsJob } from "./sky";
import { type Job, finish } from "../shared/slices";
import type { Road } from "./roads";

/** Roads you can drive (a wall mapped across one is left open there). */
export const DRIVE_KINDS = new Set(["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "service"]);

/**
 * Everything solid the world itself holds: buildings (and the castle's cells), walls, fences and hedges
 * (not where the map has one across a road), tree trunks and lampposts, as footprints for
 * buildObstacleIndex. The web game adds its own few things (what's outside front doors, shelters); the
 * native ports read this from the bake.
 */
/** Barriers you can hop over (a jump clears them); walls and hedges you can't. */
export const HOPPABLE = new Set(["fence", "barbed"]);

export function worldSolids(
  world: { solid: number[][]; roads: Road[]; barriers: { kind: string; points: number[] }[]; trees: ArrayLike<number> },
  tileSize: number,
): number[][] {
  const { buildings, fences, rest } = worldSolidParts(world, tileSize);
  return [...buildings, ...fences, ...rest];
}

type Solid = { solid: number[][]; roads: Road[]; barriers: { kind: string; points: number[] }[]; trees: ArrayLike<number> };

/**
 * worldSolids in its three parts, in that order: the buildings and the castle (world.solid), the fences
 * (hopped over in a jump), and the rest (walls, hedges, trees, lampposts).
 */
export const worldSolidParts = (world: Solid, tileSize: number) => finish(worldSolidPartsJob(world, tileSize));

/** worldSolidParts a few things at a time (slices.ts). */
export function* worldSolidPartsJob(world: Solid, tileSize: number): Job<{ buildings: number[][]; fences: number[][]; rest: number[][] }> {
  const { fences, walls, lights } = yield* solidLinesJob(world, tileSize);
  for (let k = 0; k < world.trees.length / 3; k++) {
    if (k % 2000 === 1999) yield;
    walls.push(trunk(world.trees, k));
  }
  for (const l of lights) walls.push(l);
  return { buildings: world.solid, fences, rest: walls };
}

/** The k-th tree's trunk. */
export const trunk = (trees: ArrayLike<number>, k: number) => postSolid(trees[k * 3], trees[k * 3 + 1], 0.22);

/** What's solid besides the buildings and the trees: the fences (hopped over), the walls and hedges, the lampposts. */
export const solidLines = (world: Pick<Solid, "roads" | "barriers">, tileSize: number) => finish(solidLinesJob(world, tileSize));

/** solidLines a few roads and walls at a time (slices.ts). */
export function* solidLinesJob(world: Pick<Solid, "roads" | "barriers">, tileSize: number): Job<{ fences: number[][]; walls: number[][]; lights: number[][] }> {
  const drivable = yield* roadIndexJob(world.roads.filter((r) => DRIVE_KINDS.has(r.kind)), tileSize);
  const walls: number[][] = [];
  const fences: number[][] = [];
  const HALF: Record<string, number> = { wall: 0.3, fence: 0.12, hedge: 0.5, barbed: 0.12 };
  // a wall or fence is left open only where it crosses a road you can drive (mapped across the
  // carriageway): its middle on the road, its ends not both on it. One running alongside a road or a
  // path stays solid.
  let done = 0;
  for (const b of world.barriers) {
    if (++done % 50 === 0) yield;
    // (a small closed ring of wall, a plinth: solid right through, as it's drawn)
    const ring = smallRing(b.points);
    if (ring) {
      (HOPPABLE.has(b.kind) ? fences : walls).push(ring);
      continue;
    }
    (HOPPABLE.has(b.kind) ? fences : walls).push(...lineSolids(b.points, HALF[b.kind] ?? 0.2, (mx, mz, ax, az, bx, bz) => onRoad(mx, mz, drivable) && !(onRoad(ax, az, drivable) && onRoad(bx, bz, drivable))));
  }
  return { fences, walls, lights: (yield* streetLightsJob(world.roads)).map((l) => postSolid(l.x, l.z, 0.12)) };
}
