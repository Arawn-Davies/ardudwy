import * as THREE from "three";

export type Road = {
  id: string;
  kind: string;
  width: number;
  name?: string;
  nameCy?: string;
  /** Carried over what it crosses (Pont Briwet over the Dwyryd). */
  bridge?: boolean;
  /** World coordinates, flattened: x0, z0, x1, z1, ... */
  points: number[];
};

export type Surface = "paved" | "track" | "path";

const SURFACES: Record<string, Surface> = {
  track: "track",
  bridleway: "track",
  footway: "path",
  steps: "path",
  path: "path",
};

export function surfaceOf(kind: string): Surface {
  return SURFACES[kind] ?? "paved";
}

export function parseRoads(json: unknown): Road[] {
  const list = (json as { roads?: unknown } | null)?.roads;
  if (!Array.isArray(list)) throw new Error("roads: expected an object with a roads array");
  return list.map((r, i) => {
    const path = `roads[${i}]`;
    if (typeof r !== "object" || r === null) throw new Error(`${path} must be an object`);
    const o = r as Record<string, unknown>;
    if (typeof o.id !== "string") throw new Error(`${path}.id must be a string`);
    if (typeof o.kind !== "string") throw new Error(`${path}.kind must be a string`);
    if (typeof o.width !== "number" || !(o.width > 0)) throw new Error(`${path}.width must be positive`);
    const pts = o.points;
    if (
      !Array.isArray(pts) ||
      pts.length < 4 ||
      pts.length % 2 !== 0 ||
      !pts.every((v) => typeof v === "number" && Number.isFinite(v))
    ) {
      throw new Error(`${path}.points must be an even list of at least four numbers`);
    }
    const road: Road = { id: o.id, kind: o.kind, width: o.width, points: pts as number[] };
    if (typeof o.name === "string") road.name = o.name;
    if (typeof o.nameCy === "string") road.nameCy = o.nameCy;
    if (o.bridge === true) road.bridge = true;
    return road;
  });
}

const STEP = 2; // metres between cross-sections

/** Centre line resampled so no two cross-sections are more than STEP apart. */
function centreLine(points: number[]): { x: number; z: number; dx: number; dz: number }[] {
  const pts: [number, number][] = [];
  for (let i = 0; i < points.length; i += 2) {
    const last = pts[pts.length - 1];
    if (!last || last[0] !== points[i] || last[1] !== points[i + 1]) pts.push([points[i], points[i + 1]]);
  }
  if (pts.length < 2) return [];
  const dirs = pts.slice(1).map((q, i) => {
    const len = Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]);
    return { dx: (q[0] - pts[i][0]) / len, dz: (q[1] - pts[i][1]) / len, len };
  });
  const out: { x: number; z: number; dx: number; dz: number }[] = [];
  const corner = (i: number) => {
    // direction at original vertex i: mean of the segments either side
    const a = dirs[Math.max(i - 1, 0)];
    const b = dirs[Math.min(i, dirs.length - 1)];
    const len = Math.hypot(a.dx + b.dx, a.dz + b.dz);
    return len < 1e-6 ? { dx: b.dx, dz: b.dz } : { dx: (a.dx + b.dx) / len, dz: (a.dz + b.dz) / len };
  };
  out.push({ x: pts[0][0], z: pts[0][1], ...corner(0) });
  dirs.forEach((d, i) => {
    const steps = Math.max(1, Math.ceil(d.len / STEP));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      out.push({
        x: pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t,
        z: pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t,
        dx: d.dx,
        dz: d.dz,
      });
    }
    out.push({ x: pts[i + 1][0], z: pts[i + 1][1], ...corner(i + 1) });
  });
  return out;
}

/**
 * One merged ribbon geometry for `roads`, in world coordinates. Each edge
 * vertex sits `lift` metres above the ground beneath it.
 */
export function buildRoadGeometry(
  roads: Road[],
  groundHeight: (x: number, z: number) => number,
  lift: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const index: number[] = [];
  for (const road of roads) {
    const line = centreLine(road.points);
    if (line.length < 2) continue;
    const half = road.width / 2;
    const base = positions.length / 3;
    for (const c of line) {
      const lx = c.x + c.dz * half;
      const lz = c.z - c.dx * half;
      const rx = c.x - c.dz * half;
      const rz = c.z + c.dx * half;
      positions.push(lx, groundHeight(lx, lz) + lift, lz, rx, groundHeight(rx, rz) + lift, rz);
    }
    for (let i = 0; i < line.length - 1; i++) {
      const l0 = base + i * 2;
      index.push(l0, l0 + 1, l0 + 2, l0 + 2, l0 + 1, l0 + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
