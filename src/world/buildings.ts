import * as THREE from "three";

export type Building = {
  id: number;
  /** Lowest ground under the footprint, metres. */
  base: number;
  /** Roof height, metres. */
  top: number;
  /** Its floor's level, where that's above its base (storeys.ts buildingOnFloor): its walls are measured up from it. */
  floor?: number;
  /** Footprint corners in world coordinates, flattened and not closed. */
  points: number[];
  /** What OpenStreetMap calls it: house, retail, chapel... */
  kind?: string;
  /** Middle of the wall with the front door, if it has one you can go in by. */
  door?: [number, number];
  /** Its name, where OpenStreetMap gives one (a shop's goes on a sign). */
  name?: string;
};

/** A name that reads as a shop's (the sign over its door): Siop..., ... Stores, a garage, a café, the post office. */
export const isShopName = (name: string | undefined): name is string =>
  !!name && /\b(siop|shop|stores?|garej|garage|caffi|caf[eé]|post office|swyddfa'?r post)\b/i.test(name);

export function parseBuildings(json: unknown): Building[] {
  const list = (json as { buildings?: unknown } | null)?.buildings;
  if (!Array.isArray(list)) throw new Error("buildings: expected an object with a buildings array");
  return list.map((b, i) => {
    const path = `buildings[${i}]`;
    if (typeof b !== "object" || b === null) throw new Error(`${path} must be an object`);
    const o = b as Record<string, unknown>;
    for (const key of ["id", "base", "top"] as const) {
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
    const building: Building = { id: o.id as number, base: o.base as number, top: o.top as number, points: pts as number[] };
    if (typeof o.floor === "number" && Number.isFinite(o.floor)) building.floor = o.floor; // (the bake's: measured from its floor)
    if (typeof o.kind === "string") building.kind = o.kind;
    if (typeof o.name === "string" && o.name) building.name = o.name;
    const d = o.door;
    if (Array.isArray(d) && d.length === 2 && d.every((v) => Number.isFinite(v))) building.door = [d[0], d[1]];
    return building;
  });
}

type V = [number, number, number];

function geometry(positions: number[], normals: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(normals), 3));
  g.computeBoundingSphere();
  return g;
}

const PITCH = 0.35; // roof rise per metre of the building's depth: about 35 degrees
const MIN_WALL = 2.4; // metres of wall a building keeps below its eaves
const RECTANGULAR = 0.85; // share of its bounding rectangle a footprint fills to get a gabled roof
const OVERHANG = 0.25; // metres the roof reaches past the walls

/** The footprint's rectangle, aligned with its longest wall: centre, axes, length >= depth, and how full it is. */
export function rectangleOf(px: (i: number) => number, pz: (i: number) => number, n: number, area: number) {
  let ux = 1;
  let uz = 0;
  let longest = -1;
  for (let i = 0; i < n; i++) {
    const dx = px(i + 1) - px(i);
    const dz = pz(i + 1) - pz(i);
    const len = Math.hypot(dx, dz);
    if (len > longest + 1e-9) {
      longest = len;
      ux = dx / len;
      uz = dz / len;
    }
  }
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const a = px(i) * ux + pz(i) * uz;
    const b = -px(i) * uz + pz(i) * ux;
    a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b);
  }
  if (b1 - b0 > a1 - a0) {
    // the longest wall is an end wall: turn the axes so `u` runs along the length
    [ux, uz] = [-uz, ux];
    [a0, a1, b0, b1] = [b0, b1, -a1, -a0];
  }
  const fill = Math.abs(area) / Math.max((a1 - a0) * (b1 - b0), 1e-9);
  // world position of local (a, b)
  const at = (a: number, b: number, y: number): V => [a * ux - b * uz, y, a * uz + b * ux];
  return { a0, a1, b0, b1, fill, at, u: [ux, 0, uz] as V, v: [-uz, 0, ux] as V };
}

/** How a building's roof sits: its footprint rectangle, whether it is gabled, the rise, and the eaves height. */
export function roofOf(b: Building) {
  const n = b.points.length / 2;
  const px = (i: number) => b.points[(i % n) * 2];
  const pz = (i: number) => b.points[(i % n) * 2 + 1];
  let area = 0;
  for (let i = 0; i < n; i++) area += px(i) * pz(i + 1) - px(i + 1) * pz(i);
  const rect = rectangleOf(px, pz, n, area / 2);
  const depth = rect.b1 - rect.b0;
  // (a room's height of wall above its floor, at least: on a slope, its floor's above its base)
  const room = b.top - (b.floor ?? b.base) - MIN_WALL;
  const gabled = rect.fill >= RECTANGULAR && n <= 12 && room >= 0.5;
  const rise = room >= 0.5 ? Math.min(PITCH * depth, room) : 0;
  const eaves = gabled ? b.top - rise : b.top - rise / 2;
  return { rect, depth, gabled, rise, eaves };
}

/**
 * Merged wall and roof geometry for `buildings`, in world coordinates.
 * Walls run from `footing` metres below each building's base up to its eaves.
 * Rectangular buildings get a gabled roof rising to their measured top, with
 * the ridge along their length; others a flat roof a little below the top;
 * buildings too low for a roof keep a flat one at the top.
 * `holes`, if given, says where each building's windows are, to leave open.
 */
export type WallHole = { wall: number; along: number; w: number; y0: number; y1: number };
export function buildBuildingGeometries(
  buildings: Building[],
  footing: number,
  holes?: (b: Building) => WallHole[],
): { walls: THREE.BufferGeometry; roofs: THREE.BufferGeometry } {
  const wallPos: number[] = [];
  const wallNor: number[] = [];
  const roofPos: number[] = [];
  const roofNor: number[] = [];
  const tri = (pos: number[], nor: number[], a: V, b: V, c: V, n: V) => {
    // wind the triangle so its front face is on the side the normal points to
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const facing = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
    if (facing >= 0) pos.push(...a, ...b, ...c);
    else pos.push(...a, ...c, ...b);
    nor.push(...n, ...n, ...n);
  };

  for (const b of buildings) {
    const n = b.points.length / 2;
    const px = (i: number) => b.points[(i % n) * 2];
    const pz = (i: number) => b.points[(i % n) * 2 + 1];
    let area = 0;
    for (let i = 0; i < n; i++) area += px(i) * pz(i + 1) - px(i + 1) * pz(i);
    const sign = area >= 0 ? 1 : -1;
    const lo = b.base - footing;
    const { rect, depth, gabled, rise, eaves } = roofOf(b);
    const wallHoles = holes?.(b);

    for (let i = 0; i < n; i++) {
      const dx = px(i + 1) - px(i);
      const dz = pz(i + 1) - pz(i);
      const len = Math.hypot(dx, dz);
      if (len === 0) continue;
      const normal: V = [(sign * dz) / len, 0, (-sign * dx) / len];
      // the wall as rectangles along it (s) and up it (y), leaving the window holes open
      const mine = (wallHoles ?? []).filter((h) => h.wall === i).sort((p, q) => p.along - q.along);
      const rects: [number, number, number, number][] = [];
      let cursor = 0;
      for (const h of mine) {
        const s0 = Math.max(cursor, h.along - h.w / 2);
        const s1 = Math.min(len, h.along + h.w / 2);
        if (s1 <= s0) continue;
        if (s0 > cursor) rects.push([cursor, s0, lo, eaves]);
        rects.push([s0, s1, lo, Math.max(lo, h.y0)]);
        rects.push([s0, s1, Math.min(eaves, h.y1), eaves]);
        cursor = s1;
      }
      if (cursor < len) rects.push([cursor, len, lo, eaves]);
      const ux = dx / len;
      const uz = dz / len;
      for (const [s0, s1, y0, y1] of rects) {
        if (y1 - y0 < 1e-6) continue;
        const a: V = [px(i) + ux * s0, y0, pz(i) + uz * s0];
        const b1: V = [px(i) + ux * s1, y0, pz(i) + uz * s1];
        const c: V = [px(i) + ux * s1, y1, pz(i) + uz * s1];
        const d: V = [px(i) + ux * s0, y1, pz(i) + uz * s0];
        tri(wallPos, wallNor, a, b1, c, normal);
        tri(wallPos, wallNor, a, c, d, normal);
      }
    }

    if (gabled) {
      const { a0, a1, b0, b1, at, u, v } = rect;
      const mid = (b0 + b1) / 2;
      const back: V = [-u[0], 0, -u[2]];
      // the triangular end walls up to the ridge
      tri(wallPos, wallNor, at(a0, b0, eaves), at(a0, b1, eaves), at(a0, mid, b.top), back);
      tri(wallPos, wallNor, at(a1, b0, eaves), at(a1, b1, eaves), at(a1, mid, b.top), u);
      // the two slopes, overhanging the walls
      const slope = rise / (depth / 2);
      const drop = OVERHANG * slope;
      for (const side of [-1, 1]) {
        const edge = side < 0 ? b0 - OVERHANG : b1 + OVERHANG;
        const len = Math.hypot(slope, 1);
        const normal: V = [(v[0] * side * slope) / len, 1 / len, (v[2] * side * slope) / len];
        const e0 = at(a0 - OVERHANG, edge, eaves - drop);
        const e1 = at(a1 + OVERHANG, edge, eaves - drop);
        const r1 = at(a1 + OVERHANG, mid, b.top);
        const r0 = at(a0 - OVERHANG, mid, b.top);
        tri(roofPos, roofNor, e0, e1, r1, normal);
        tri(roofPos, roofNor, e0, r1, r0, normal);
      }
      continue;
    }

    const contour = Array.from({ length: n }, (_, i) => new THREE.Vector2(px(i), pz(i)));
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, [])) {
      tri(
        roofPos,
        roofNor,
        [contour[i].x, eaves, contour[i].y],
        [contour[j].x, eaves, contour[j].y],
        [contour[k].x, eaves, contour[k].y],
        [0, 1, 0],
      );
    }
  }
  return { walls: geometry(wallPos, wallNor), roofs: geometry(roofPos, roofNor) };
}

