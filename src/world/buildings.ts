import * as THREE from "three";
import { region } from "../region/active";
import { resolvedLook } from "../region/look";

export type Building = {
  id: number;
  /** Lowest ground under the footprint, metres. */
  base: number;
  /** Roof height, metres. */
  top: number;
  /** Which way its roof's ridge runs (a unit x, z), where it's set (a house of a terrace: along the row, terraces.ts). */
  ridge?: [number, number];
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
    const ridge = o.ridge as unknown;
    if (Array.isArray(ridge) && ridge.length === 2 && ridge.every((v) => typeof v === "number" && Number.isFinite(v))) building.ridge = [ridge[0], ridge[1]];
    if (typeof o.kind === "string") building.kind = o.kind;
    if (typeof o.name === "string" && o.name) building.name = o.name;
    const d = o.door;
    if (Array.isArray(d) && d.length === 2 && d.every((v) => Number.isFinite(v))) building.door = [d[0], d[1]];
    return building;
  }).filter(b => b.kind !== "no");
}

type V = [number, number, number];

function geometry(positions: number[], normals: number[], colours?: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(normals), 3));
  if (colours) g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(colours), 3));
  g.computeBoundingSphere();
  return g;
}

const PITCH = 0.35; // roof rise per metre of the building's depth: about 35 degrees

/** A number from 0 to 1 for building `id` and `salt`, the same every time (each house's own colour). */
function hashed(id: number, salt: number): number {
  let h = (Math.imul(id | 0, 0x9e3779b1) ^ Math.imul(Math.floor(id / 4294967296) | 0, 0x85ebca6b) ^ Math.imul(salt, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
// painted houses: the region's paints (regions/<id>: as often painted as bare stone round Harlech)
const REGION_LOOK = resolvedLook(region());

/**
 * A building's walls' colour (multiplying their photo): mostly its stone (WALL_COLOUR) a shade lighter or darker,
 * a third of them painted; and its roof's, the slate a shade either way. Each house its own, so a row of them
 * reads as houses, not one block.
 */
export function buildingColours(b: Building, look: { paints: number[]; wall: number; roof: number } = REGION_LOOK): { wall: THREE.Color; roof: THREE.Color } {
  const shade = 0.86 + 0.22 * hashed(b.id, 1);
  const paints = look.paints;
  const wall = paints.length && hashed(b.id, 2) < 0.33 ? new THREE.Color(paints[Math.floor(hashed(b.id, 3) * paints.length)]) : new THREE.Color(look.wall).multiplyScalar(shade);
  const roof = new THREE.Color(look.roof).multiplyScalar(0.85 + 0.3 * hashed(b.id, 4));
  for (const c of [wall, roof]) (c.r = Math.min(1, c.r)), (c.g = Math.min(1, c.g)), (c.b = Math.min(1, c.b));
  return { wall, roof };
}

/** A chimney stack: how far it stands above the ridge, and its size (along the ridge, across it). */
const STACK = { above: 0.9, along: 0.55, across: 0.8 };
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

/** `rect` turned a quarter, so `u` runs along what was its width. */
function turned(rect: ReturnType<typeof rectangleOf>): ReturnType<typeof rectangleOf> {
  const [ux, , uz] = rect.u;
  const [nx, nz] = [-uz, ux];
  const at = (a: number, b: number, y: number): V => [a * nx - b * nz, y, a * nz + b * nx];
  return { ...rect, a0: rect.b0, a1: rect.b1, b0: -rect.a1, b1: -rect.a0, at, u: [nx, 0, nz] as V, v: [-nz, 0, nx] as V };
}

/** How a building's roof sits: its footprint rectangle, whether it is gabled, the rise, and the eaves height. */
/** What OpenStreetMap maps as a roof on posts, with no walls (a filling station's canopy, a carport): driven under. */
const CANOPIES = new Set(["roof", "carport"]);
const CANOPY_CLEAR = 2.6; // metres under a canopy above its floor, at least: a car's and a walker's headroom
const CANOPY_DEPTH = 0.6; // metres from a canopy's underside to its top
const POST = 0.3; // a canopy's posts: this square, standing just inside each corner
const POST_INSET = 0.1;

export const isCanopy = (b: { kind?: string }) => !!b.kind && CANOPIES.has(b.kind);

/**
 * A canopy's blocks: its roof, from its underside to its top (walked and driven under), then a post at each
 * corner of it, from the ground to the underside. Nothing for any other building.
 */
export function canopySolids(b: Building): { points: number[]; bottom: number; top: number }[] {
  if (!isCanopy(b)) return [];
  const floor = b.floor ?? b.base;
  const top = Math.max(b.top, floor + CANOPY_CLEAR + CANOPY_DEPTH);
  const under = top - CANOPY_DEPTH;
  const { rect } = roofOf(b);
  const { a0, a1, b0, b1, at } = rect;
  const posts = [
    [a0 + POST_INSET, b0 + POST_INSET],
    [a1 - POST_INSET - POST, b0 + POST_INSET],
    [a1 - POST_INSET - POST, b1 - POST_INSET - POST],
    [a0 + POST_INSET, b1 - POST_INSET - POST],
  ].map(([a, bb]) => {
    const points = [at(a, bb, 0), at(a + POST, bb, 0), at(a + POST, bb + POST, 0), at(a, bb + POST, 0)].flatMap((q) => [q[0], q[2]]);
    return { points, bottom: -Infinity, top: under };
  });
  return [{ points: b.points, bottom: under, top }, ...posts];
}

export function roofOf(b: Building) {
  const n = b.points.length / 2;
  const px = (i: number) => b.points[(i % n) * 2];
  const pz = (i: number) => b.points[(i % n) * 2 + 1];
  let area = 0;
  for (let i = 0; i < n; i++) area += px(i) * pz(i + 1) - px(i + 1) * pz(i);
  let rect = rectangleOf(px, pz, n, area / 2);
  // (a house of a terrace: its ridge along the row, though it's deeper than it's wide)
  if (b.ridge && Math.abs(rect.u[0] * b.ridge[0] + rect.u[2] * b.ridge[1]) < 0.5) rect = turned(rect);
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
): { walls: THREE.BufferGeometry; roofs: THREE.BufferGeometry; stacks: THREE.BufferGeometry } {
  const wallPos: number[] = [];
  const wallNor: number[] = [];
  const roofPos: number[] = [];
  const roofNor: number[] = [];
  const wallCol: number[] = [];
  const roofCol: number[] = [];
  const stackPos: number[] = [];
  const stackNor: number[] = [];
  const stackCol: number[] = [];
  /** Colour the vertices laid since the last call: the walls and roof of the building just done. */
  const paint = (c: { wall: THREE.Color; roof: THREE.Color } | undefined) => {
    if (!c) return;
    while (wallCol.length < wallPos.length) wallCol.push(c.wall.r, c.wall.g, c.wall.b);
    while (roofCol.length < roofPos.length) roofCol.push(c.roof.r, c.roof.g, c.roof.b);
  };
  let colours: { wall: THREE.Color; roof: THREE.Color } | undefined;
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
    paint(colours);
    colours = buildingColours(b);
    const n = b.points.length / 2;
    const px = (i: number) => b.points[(i % n) * 2];
    const pz = (i: number) => b.points[(i % n) * 2 + 1];
    let area = 0;
    for (let i = 0; i < n; i++) area += px(i) * pz(i + 1) - px(i + 1) * pz(i);
    const sign = area >= 0 ? 1 : -1;
    const lo = b.base - footing;
    const { rect, depth, gabled, rise, eaves } = roofOf(b);
    const wallHoles = holes?.(b);

    const canopy = canopySolids(b);
    if (canopy.length) {
      // a roof on posts: its edge from its underside up, its top and underside, and the posts
      const [{ bottom: under, top }, ...posts] = canopy;
      const face = (pos: number[], nor: number[], a: V, b1: V, c: V, d: V, normal: V) => {
        tri(pos, nor, a, b1, c, normal);
        tri(pos, nor, a, c, d, normal);
      };
      for (let i = 0; i < n; i++) {
        const dx = px(i + 1) - px(i), dz = pz(i + 1) - pz(i), len = Math.hypot(dx, dz);
        if (len === 0) continue;
        const normal: V = [(sign * dz) / len, 0, (-sign * dx) / len];
        face(wallPos, wallNor, [px(i), under, pz(i)], [px(i + 1), under, pz(i + 1)], [px(i + 1), top, pz(i + 1)], [px(i), top, pz(i)], normal);
      }
      for (const post of posts) {
        const q = post.points;
        const cx = (q[0] + q[2] + q[4] + q[6]) / 4, cz = (q[1] + q[3] + q[5] + q[7]) / 4;
        for (let k = 0; k < 4; k++) {
          const x0 = q[k * 2], z0 = q[k * 2 + 1], x1 = q[((k + 1) % 4) * 2], z1 = q[((k + 1) % 4) * 2 + 1];
          const mx = (x0 + x1) / 2 - cx, mz = (z0 + z1) / 2 - cz, m = Math.hypot(mx, mz) || 1;
          face(wallPos, wallNor, [x0, lo, z0], [x1, lo, z1], [x1, under, z1], [x0, under, z0], [mx / m, 0, mz / m]);
        }
      }
      const contour = Array.from({ length: n }, (_, i) => new THREE.Vector2(px(i), pz(i)));
      for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, [])) {
        const at = (y: number, m: number): V => [contour[m].x, y, contour[m].y];
        tri(roofPos, roofNor, at(top, i), at(top, j), at(top, k), [0, 1, 0]);
        tri(roofPos, roofNor, at(under, i), at(under, j), at(under, k), [0, -1, 0]);
      }
      continue;
    }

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
      // a house's chimney stack, on the ridge at one gable end (a row's houses each with their own)
      if (Math.abs(area) / 2 < 220) {
        const c = a1 - STACK.along / 2 - 0.15;
        const y0 = b.top - rise * 0.5, y1 = b.top + STACK.above;
        const ha = STACK.along / 2, hb = STACK.across / 2;
        const p = (a: number, bb: number, y: number) => at(c + a, mid + bb, y);
        const side = (q0: V, q1: V, q2: V, q3: V, nrm: V) => {
          tri(stackPos, stackNor, q0, q1, q2, nrm);
          tri(stackPos, stackNor, q0, q2, q3, nrm);
        };
        side(p(-ha, -hb, y0), p(-ha, hb, y0), p(-ha, hb, y1), p(-ha, -hb, y1), back);
        side(p(ha, -hb, y0), p(ha, hb, y0), p(ha, hb, y1), p(ha, -hb, y1), u);
        side(p(-ha, -hb, y0), p(ha, -hb, y0), p(ha, -hb, y1), p(-ha, -hb, y1), [-v[0], 0, -v[2]]);
        side(p(-ha, hb, y0), p(ha, hb, y0), p(ha, hb, y1), p(-ha, hb, y1), v);
        side(p(-ha, -hb, y1), p(ha, -hb, y1), p(ha, hb, y1), p(-ha, hb, y1), [0, 1, 0]);
        while (stackCol.length < stackPos.length) stackCol.push(colours.wall.r, colours.wall.g, colours.wall.b);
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
  paint(colours);
  return { walls: geometry(wallPos, wallNor, wallCol), roofs: geometry(roofPos, roofNor, roofCol), stacks: geometry(stackPos, stackNor, stackCol) };
}


// Infer a garden entrance only for a single, rectangular home with a
// centred entrance. Leave shops, blocks, extensions and small sheds alone.
const gardenEntrances = new WeakMap<Building, Building | null>();
export function gardenEntrance(b: Building): Building | null {
  if (!b.door || b.points.length !== 8 || !["house","detached","semidetached_house","bungalow"].includes(b.kind ?? "")) return null;
  const cached = gardenEntrances.get(b);
  if (cached !== undefined) return cached;
  const p = b.points;
  for (let i=0;i<8;i+=2) {
    const x = (j:number) => p[(i+2*j)%8], z = (j:number) => p[(i+2*j+1)%8];
    const dx=x(1)-x(0), dz=z(1)-z(0), sx=x(3)-x(0), sz=z(3)-z(0);
    const width=Math.hypot(dx,dz), depth=Math.hypot(sx,sz);
    if (width<4 || width>12 || depth<7 || depth>18) continue;
    if (Math.abs(dx*sx+dz*sz)>0.04*width*depth || Math.hypot(x(2)-x(3)-dx,z(2)-z(3)-dz)>0.15) continue;
    if (Math.hypot((x(0)+x(1))/2-b.door[0],(z(0)+z(1))/2-b.door[1])>0.1) continue;
    const rear: Building = {...b,door:[(x(2)+x(3))/2,(z(2)+z(3))/2]};
    gardenEntrances.set(b,rear);
    return rear;
  }
  gardenEntrances.set(b,null);
  return null;
}
