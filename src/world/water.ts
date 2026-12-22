import { spatialCells } from "./spatialCells";
import * as THREE from "three";

export type Water = {
  id: number;
  /** Surface height, metres. */
  level: number;
  /** Outline in world coordinates, flattened and not closed. */
  points: number[];
  /** Its islands (a multipolygon's inner rings), each flattened like `points`: dry land, not water. */
  holes?: number[][];
};

export function parseWater(json: unknown): Water[] {
  const list = (json as { water?: unknown } | null)?.water;
  if (!Array.isArray(list)) throw new Error("water: expected an object with a water array");
  return list.map((w, i) => {
    const path = `water[${i}]`;
    if (typeof w !== "object" || w === null) throw new Error(`${path} must be an object`);
    const o = w as Record<string, unknown>;
    for (const key of ["id", "level"] as const) {
      if (typeof o[key] !== "number" || !Number.isFinite(o[key])) {
        throw new Error(`${path}.${key} must be a number`);
      }
    }
    const pts = o.points;
    if (
      !Array.isArray(pts) ||
      pts.length < 6 ||
      pts.length % 2 !== 0 ||
      !pts.every((v) => typeof v === "number" && Number.isFinite(v))
    ) {
      throw new Error(`${path}.points must be an even list of at least six numbers`);
    }
    const holes = Array.isArray(o.holes)
      ? (o.holes as unknown[]).filter(
          (h): h is number[] => Array.isArray(h) && h.length >= 6 && h.length % 2 === 0 && h.every((v) => typeof v === "number" && Number.isFinite(v)),
        )
      : [];
    return { id: o.id as number, level: o.level as number, points: pts as number[], ...(holes.length ? { holes } : {}) };
  });
}

/** One merged, upward-facing sheet per body of water, `lift` metres above its level. */
export function buildWaterGeometry(water: Water[], lift: number): THREE.BufferGeometry {
  const positions: number[] = [];
  for (const w of water) {
    const y = w.level + lift;
    const ring = (pts: number[]) => {
      const out: THREE.Vector2[] = [];
      for (let i = 0; i < pts.length; i += 2) out.push(new THREE.Vector2(pts[i], pts[i + 1]));
      // (a closing point repeating the first is dropped here: triangulateShape drops it in place, and the
      // indices into `all` would then run one off)
      if (out.length > 1 && out[0].equals(out[out.length - 1])) out.pop();
      return out;
    };
    const contour = ring(w.points);
    const holes = (w.holes ?? []).map(ring);
    // the triangles' indices run through the outline's points, then each hole's (an island left dry)
    const all = contour.concat(...holes);
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, holes)) {
      const a = all[i];
      let b = all[j];
      let c = all[k];
      // front face up: (b - a) x (c - a) must point along +Y
      if ((b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y) < 0) [b, c] = [c, b];
      positions.push(a.x, y, a.y, b.x, y, b.y, c.x, y, c.y);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(positions.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.computeBoundingSphere();
  return g;
}

/** The water bodies, each with its bounding box (checked first: cheap), for waterSurface. */
export type WaterIndex = { w: Water; x0: number; z0: number; x1: number; z1: number }[];

export function indexWater(water: Water[]): WaterIndex {
  return water.map((w) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < w.points.length; i += 2) {
      x0 = Math.min(x0, w.points[i]);
      x1 = Math.max(x1, w.points[i]);
      z0 = Math.min(z0, w.points[i + 1]);
      z1 = Math.max(z1, w.points[i + 1]);
    }
    return { w, x0, z0, x1, z1 };
  });
}

function inRing(pts: number[], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
    const xi = pts[i], zi = pts[i + 1], xj = pts[j], zj = pts[j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/** How far over its level a lake's sheet is drawn: ground standing above that hides it, a bank, not the lake. */
export const WATER_LIFT = 0.05;

const nearbyWater = spatialCells<WaterIndex[number]>(512, (box) => box);

/**
 * The surface of the water at (x, z), where the ground is `ground`, or undefined where it's dry: the sea at
 * `sea` (its level, raised in a surge) over ground below it, right to its edge; a lake, the reservoir or a
 * river at its own level, except on an island or a bank. The same answer in both games: a car stops at it, an
 * aircraft rolling onto it ditches, and you swim in it.
 */
export function waterSurface(x: number, z: number, ground: number, sea: number, index: WaterIndex): number | undefined {
  if (ground < sea) return sea;
  for (const b of nearbyWater(index, x, z)) {
    if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
    if (!inRing(b.w.points, x, z) || (b.w.holes ?? []).some((h) => inRing(h, x, z)) || ground > b.w.level + WATER_LIFT) continue; // (wet only where it's drawn)
    return b.w.level;
  }
  return undefined;
}
