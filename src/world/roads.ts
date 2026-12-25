import * as THREE from "three";
import { type Job, batches, finish } from "../shared/slices";
import { lot } from "./houseStyle";
import { skinIndex } from "./skins";

export const ROAD_LIFT = 0.15; // render clearance above the terrain, in metres

export type Road = {
  id: string;
  kind: string;
  width: number;
  name?: string;
  nameCy?: string;
  /** Its number (A496, B4573), for the map's shields. */
  ref?: string;
  /** Carried over what it crosses (Pont Briwet over the Dwyryd). */
  bridge?: boolean;
  /** World coordinates, flattened: x0, z0, x1, z1, ... */
  points: number[];
  /** Fitted between the buildings either side (pipeline roads.py fit_roads): its half-widths, left and right, at
   * each point: l0, r0, l1, r1, ... (left: towards -z of a road running +x). Else `width` / 2 either side. */
  edges?: number[];
};

export type Surface = "paved" | "track" | "path";

const SURFACES: Record<string, Surface> = {
  track: "track",
  bridleway: "track",
  footway: "path",
  steps: "path",
  path: "path",
};

/** The way it's drawn: a footway or public steps in tarmac, as a road; a path across country as earth. */
export function drawnAs(kind: string): Surface {
  return kind === "footway" || kind === "steps" ? "paved" : surfaceOf(kind);
}
const TARMAC = [0x6b6b6b, 0x747370, 0x5f6062, 0x7a7873, 0x6f6e6c];

export function surfaceOf(kind: string): Surface {
  return SURFACES[kind] ?? "paved";
}

export const parseRoads = (json: unknown): Road[] => finish(parseRoadsJob(json));

/** parseRoads a few at a time (slices.ts). */
export function* parseRoadsJob(json: unknown): Job<Road[]> {
  const list = (json as { roads?: unknown } | null)?.roads;
  if (!Array.isArray(list)) throw new Error("roads: expected an object with a roads array");
  const read = (r: unknown, i: number): Road => {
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
    if (typeof o.ref === "string") road.ref = o.ref;
    if (o.bridge === true) road.bridge = true;
    if (o.edges !== undefined) {
      const e = o.edges;
      if (!Array.isArray(e) || e.length !== pts.length || !e.every((v) => typeof v === "number" && v >= 0))
        throw new Error(`${path}.edges must be a half-width left and right for each point`);
      road.edges = e as number[];
    }
    return road;
  };
  const out: Road[] = [];
  yield* batches(list as unknown[], 100, (some) => {
    for (const r of some) out.push(read(r, out.length));
  });
  return out;
}

const STEP = 2; // metres between cross-sections

/** Centre line resampled so no two cross-sections are more than STEP apart. */
export function waySections(points: number[], edges?: number[]): { x: number; z: number; dx: number; dz: number; l: number; r: number }[] {
  const pts: [number, number][] = [];
  const sides: [number, number][] = []; // (each point's half-widths, where the road has its own: else 0)
  for (let i = 0; i < points.length; i += 2) {
    const last = pts[pts.length - 1];
    if (!last || last[0] !== points[i] || last[1] !== points[i + 1]) {
      pts.push([points[i], points[i + 1]]);
      sides.push(edges ? [edges[i], edges[i + 1]] : [0, 0]);
    }
  }
  if (pts.length < 2) return [];
  const dirs = pts.slice(1).map((q, i) => {
    const len = Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]);
    return { dx: (q[0] - pts[i][0]) / len, dz: (q[1] - pts[i][1]) / len, len };
  });
  const out: { x: number; z: number; dx: number; dz: number; l: number; r: number }[] = [];
  const corner = (i: number) => {
    // direction at original vertex i: mean of the segments either side
    const a = dirs[Math.max(i - 1, 0)];
    const b = dirs[Math.min(i, dirs.length - 1)];
    const len = Math.hypot(a.dx + b.dx, a.dz + b.dz);
    return len < 1e-6 ? { dx: b.dx, dz: b.dz } : { dx: (a.dx + b.dx) / len, dz: (a.dz + b.dz) / len };
  };
  out.push({ x: pts[0][0], z: pts[0][1], ...corner(0), l: sides[0][0], r: sides[0][1] });
  dirs.forEach((d, i) => {
    const steps = Math.max(1, Math.ceil(d.len / STEP));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      out.push({
        x: pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t,
        z: pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t,
        dx: d.dx,
        dz: d.dz,
        l: sides[i][0] + (sides[i + 1][0] - sides[i][0]) * t,
        r: sides[i][1] + (sides[i + 1][1] - sides[i][1]) * t,
      });
    }
    out.push({ x: pts[i + 1][0], z: pts[i + 1][1], ...corner(i + 1), l: sides[i + 1][0], r: sides[i + 1][1] });
  });
  return out;
}

/**
 * One merged ribbon geometry for `roads`, in world coordinates. Each edge
 * vertex sits `lift` metres above the ground beneath it; a bridge's, above
 * its deck (`deckHeight`), over whatever passes under it: by the ground's
 * height there, which is the way's underneath, the bridge's road fell to it.
 */
export function buildRoadGeometry(
  roads: Road[],
  groundHeight: (x: number, z: number) => number,
  lift: number,
  deckHeight = groundHeight,
): THREE.BufferGeometry {
  const positions: number[] = [], colours: number[] = [], skins: number[] = [];
  const index: number[] = [];
  const asphalt = skinIndex("asphalt");
  for (const road of roads) {
    // (each road its own age of tarmac: newly laid and dark, or worn pale; a footway paler, and under a road it meets)
    const footway = surfaceOf(road.kind) !== "paved";
    const [x0, z0] = road.points;
    const tone = new THREE.Color(footway ? 0x86837d : TARMAC[Math.floor(lot(Math.round(x0), Math.round(z0), 31) * TARMAC.length)]);
    const line = waySections(road.points, road.edges);
    if (line.length < 2) continue;
    const half = road.width / 2;
    const base = positions.length / 3;
    const height = road.bridge ? deckHeight : groundHeight;
    for (const c of line) {
      // (its own half-widths where it's fitted between houses; its kind's width else)
      const left = road.edges ? c.l : half, right = road.edges ? c.r : half;
      const lx = c.x + c.dz * left;
      const lz = c.z - c.dx * left;
      const rx = c.x - c.dz * right;
      const rz = c.z + c.dx * right;
      const up = footway ? lift - 0.02 : lift;
      positions.push(lx, height(lx, lz) + up, lz, rx, height(rx, rz) + up, rz);
      colours.push(tone.r, tone.g, tone.b, tone.r, tone.g, tone.b);
      skins.push(asphalt, 0, asphalt, 0);
    }
    for (let i = 0; i < line.length - 1; i++) {
      const l0 = base + i * 2;
      index.push(l0, l0 + 1, l0 + 2, l0 + 2, l0 + 1, l0 + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(colours), 3)); // (used by the paved ways only)
  g.setAttribute("skin", new THREE.BufferAttribute(new Float32Array(skins), 2));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
