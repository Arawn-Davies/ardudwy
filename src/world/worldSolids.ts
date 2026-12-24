import { lineSolids, postSolid } from "./solids";
import { smallRing } from "./barriers";
import { buildRoadIndex, onRoad } from "./roadIndex";
import { placeStreetLights } from "./sky";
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
export function worldSolidParts(world: Solid, tileSize: number): { buildings: number[][]; fences: number[][]; rest: number[][] } {
  const { fences, walls, lights } = solidLines(world, tileSize);
  for (let k = 0; k < world.trees.length / 3; k++) walls.push(trunk(world.trees, k));
  for (const l of lights) walls.push(l);
  return { buildings: world.solid, fences, rest: walls };
}

/** The k-th tree's trunk. */
export const trunk = (trees: ArrayLike<number>, k: number) => postSolid(trees[k * 3], trees[k * 3 + 1], 0.22);

/** What's solid besides the buildings and the trees: the fences (hopped over), the walls and hedges, the lampposts. */
export function solidLines(world: Pick<Solid, "roads" | "barriers">, tileSize: number): { fences: number[][]; walls: number[][]; lights: number[][] } {
  const drivable = buildRoadIndex(world.roads.filter((r) => DRIVE_KINDS.has(r.kind)), tileSize);
  const walls: number[][] = [];
  const fences: number[][] = [];
  const HALF: Record<string, number> = { wall: 0.3, fence: 0.12, hedge: 0.5, barbed: 0.12 };
  // a wall or fence is left open only where it crosses a road you can drive (mapped across the
  // carriageway): its middle on the road, its ends not both on it. One running alongside a road or a
  // path stays solid.
  for (const b of world.barriers) {
    // (a small closed ring of wall, a plinth: solid right through, as it's drawn)
    const ring = smallRing(b.points);
    if (ring) {
      (HOPPABLE.has(b.kind) ? fences : walls).push(ring);
      continue;
    }
    (HOPPABLE.has(b.kind) ? fences : walls).push(...lineSolids(b.points, HALF[b.kind] ?? 0.2, (mx, mz, ax, az, bx, bz) => onRoad(mx, mz, drivable) && !(onRoad(ax, az, drivable) && onRoad(bx, bz, drivable))));
  }
  return { fences, walls, lights: placeStreetLights(world.roads).map((l) => postSolid(l.x, l.z, 0.12)) };
}
