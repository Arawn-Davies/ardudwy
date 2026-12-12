import * as THREE from "three";

export type Water = {
  id: number;
  /** Surface height, metres. */
  level: number;
  /** Outline in world coordinates, flattened and not closed. */
  points: number[];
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
    return { id: o.id as number, level: o.level as number, points: pts as number[] };
  });
}

/** One merged, upward-facing sheet per body of water, `lift` metres above its level. */
export function buildWaterGeometry(water: Water[], lift: number): THREE.BufferGeometry {
  const positions: number[] = [];
  for (const w of water) {
    const y = w.level + lift;
    const contour: THREE.Vector2[] = [];
    for (let i = 0; i < w.points.length; i += 2) contour.push(new THREE.Vector2(w.points[i], w.points[i + 1]));
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, [])) {
      const a = contour[i];
      let b = contour[j];
      let c = contour[k];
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
