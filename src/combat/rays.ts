import type { ObstacleIndex } from "../world/obstacles";
import { tileKey } from "../world/tileGrid";

type V3 = { x: number; y: number; z: number };
export type Hit = { kind: "person" | "wall" | "ground" | "nothing"; index?: number; distance: number };

const BODY_RADIUS = 0.22;
const BODY_HEIGHT = 1.1; // people are drawn at 0.6 of life size
const GROUND_STEP = 1; // metres between checks against the terrain

/** Footprint edges near the 2D segment (x0, z0)-(x1, z1). */
function* edgesNear(walls: ObstacleIndex, x0: number, z0: number, x1: number, z1: number) {
  const seen = new Set<number[]>();
  const len = Math.hypot(x1 - x0, z1 - z0);
  const steps = Math.max(1, Math.ceil(len / (walls.size / 4)));
  for (let s = 0; s <= steps; s++) {
    const x = x0 + ((x1 - x0) * s) / steps;
    const z = z0 + ((z1 - z0) * s) / steps;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const key = tileKey(Math.floor(x / walls.size) + dx, Math.floor(z / walls.size) + dz);
        for (const f of walls.chunks.get(key) ?? []) {
          if (seen.has(f)) continue;
          seen.add(f);
          const n = f.length / 2;
          for (let i = 0; i < n; i++) {
            yield [f[i * 2], f[i * 2 + 1], f[((i + 1) % n) * 2], f[((i + 1) % n) * 2 + 1]];
          }
        }
      }
    }
  }
}

/** Fraction along (x0,z0)-(x1,z1) where it first crosses a building wall, or undefined. */
function firstWall(walls: ObstacleIndex, x0: number, z0: number, x1: number, z1: number): number | undefined {
  const rx = x1 - x0;
  const rz = z1 - z0;
  let best: number | undefined;
  for (const [ax, az, bx, bz] of edgesNear(walls, x0, z0, x1, z1)) {
    const sx = bx - ax;
    const sz = bz - az;
    const den = rx * sz - rz * sx;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((ax - x0) * sz - (az - z0) * sx) / den;
    const u = ((ax - x0) * rz - (az - z0) * rx) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && (best === undefined || t < best)) best = t;
  }
  return best;
}

/**
 * What a shot from `origin` along unit vector `dir` hits first within
 * `range`: a person (a 0.35 m by 1.8 m upright cylinder standing at `y`),
 * a building wall, the ground, or nothing.
 */
export function firstHit(
  origin: V3,
  dir: V3,
  range: number,
  people: { x: number; z: number; y: number }[],
  groundHeight: (x: number, z: number) => number,
  walls: ObstacleIndex | undefined,
): Hit {
  let best: Hit = { kind: "nothing", distance: range };

  const hl2 = dir.x * dir.x + dir.z * dir.z;
  if (hl2 > 1e-12) {
    people.forEach((p, index) => {
      const ox = origin.x - p.x;
      const oz = origin.z - p.z;
      const b = 2 * (dir.x * ox + dir.z * oz);
      const c = ox * ox + oz * oz - BODY_RADIUS * BODY_RADIUS;
      const disc = b * b - 4 * hl2 * c;
      if (disc < 0) return;
      const root = Math.sqrt(disc);
      const t0 = (-b - root) / (2 * hl2);
      const t1 = (-b + root) / (2 * hl2);
      if (t1 < 0) return;
      const tIn = Math.max(t0, 0);
      if (tIn >= best.distance) return;
      const yIn = origin.y + dir.y * tIn;
      const yOut = origin.y + dir.y * t1;
      if (Math.max(yIn, yOut) < p.y || Math.min(yIn, yOut) > p.y + BODY_HEIGHT) return;
      best = { kind: "person", index, distance: tIn };
    });
  }

  if (walls) {
    const f = firstWall(walls, origin.x, origin.z, origin.x + dir.x * range, origin.z + dir.z * range);
    if (f !== undefined && f * range < best.distance) best = { kind: "wall", distance: f * range };
  }

  for (let t = GROUND_STEP; t < best.distance; t += GROUND_STEP) {
    if (origin.y + dir.y * t < groundHeight(origin.x + dir.x * t, origin.z + dir.z * t)) {
      best = { kind: "ground", distance: t };
      break;
    }
  }
  return best;
}

/** Whether nothing solid stands between two points on the ground. */
export function lineOfSight(x0: number, z0: number, x1: number, z1: number, walls: ObstacleIndex | undefined): boolean {
  return !walls || firstWall(walls, x0, z0, x1, z1) === undefined;
}
