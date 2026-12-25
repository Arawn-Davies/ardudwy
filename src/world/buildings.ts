import { batches, finish, type Job } from "../shared/slices";
import * as THREE from "three";
import { type HouseStyle, styleOf } from "./houseStyle";
import { type SkinName, skinIndex } from "./skins";
import { isWaitingShelter } from "./usage";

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
  /** The region it's in, on a map of several, if not the first's: what it's built of is that region's. */
  region?: string;
};

/** A name that reads as a shop's (the sign over its door): Siop..., ... Stores, a garage, a café, the post office. */
export const isShopName = (name: string | undefined): name is string =>
  !!name && /\b(siop|shop|stores?|garej|garage|caffi|caf[eé]|post office|swyddfa'?r post)\b/i.test(name);

export const parseBuildings = (json: unknown): Building[] => finish(parseBuildingsJob(json));
/** parseBuildings a few at a time (slices.ts). */
export function* parseBuildingsJob(json: unknown): Job<Building[]> {
  const list = (json as { buildings?: unknown } | null)?.buildings;
  if (!Array.isArray(list)) throw new Error("buildings: expected an object with a buildings array");
  const read = (b: unknown, i: number) => {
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
    if (typeof o.region === "string") building.region = o.region;
    const d = o.door;
    if (Array.isArray(d) && d.length === 2 && d.every((v) => Number.isFinite(v))) building.door = [d[0], d[1]];
    if (isWaitingShelter(building.name)) {
      building.kind = "roof";
      delete building.door;
      building.top = Math.min(building.top, (building.floor ?? building.base) + SHELTER_TOP);
    }
    return building;
  };
  const out: Building[] = [];
  let i = 0;
  yield* batches(list as unknown[], 100, (some) => {
    for (const b of some) {
      const building = read(b, i++);
      if (building.kind !== "no") out.push(building);
    }
  });
  return out;
}

type V = [number, number, number];

function geometry(positions: number[], normals: number[], colours: number[], skins: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(normals), 3));
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(colours), 3));
  g.setAttribute("skin", new THREE.BufferAttribute(new Float32Array(skins), 2)); // (skins.ts: its number, and metres above the ground)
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
/**
 * A building's walls' average colour and its roof's, as its style has them (houseStyle.ts), each house a shade
 * lighter or darker than the next, so a row of them reads as houses, not one block.
 */
export function buildingColours(b: Building, style: HouseStyle = styleOf(b)): { wall: THREE.Color; upper: THREE.Color; roof: THREE.Color } {
  const shade = 0.93 + 0.14 * hashed(b.id, 1);
  const wall = new THREE.Color(style.tint).multiplyScalar(shade);
  const upper = style.upper ? new THREE.Color(style.upper.tint).multiplyScalar(shade) : wall;
  const roof = new THREE.Color(style.roofTint).multiplyScalar(0.88 + 0.24 * hashed(b.id, 4));
  for (const c of [wall, upper, roof]) (c.r = Math.min(1, c.r)), (c.g = Math.min(1, c.g)), (c.b = Math.min(1, c.b));
  return { wall, upper, roof };
}

/** A chimney stack: how far it stands above the ridge, and its size (along the ridge, across it). */
const STACK = { above: 0.9, along: 0.55, across: 0.8 };
// metres of wall a building keeps below its eaves: enough for a row of windows over its floor (facades.ts STOREY_FITS;
// at 2.4 it was 3 cm short, and one building in five that you can go into had no windows at all)
const MIN_WALL = 2.45;
const MOST_ROOF = 0.45; // of its height over its floor: a wide building's roof is low, not all of it but the ground floor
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
const SHELTER_TOP = CANOPY_CLEAR + CANOPY_DEPTH; // a tram or bus shelter's top above its floor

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

type Roof = { rect: ReturnType<typeof rectangleOf>; depth: number; gabled: boolean; rise: number; eaves: number; wings: Wing[] };
const roofs = new WeakMap<Building, Roof & { top: number }>();
export function roofOf(b: Building): Roof {
  const had = roofs.get(b);
  if (had && had.top === b.top) return had;
  const roof = { ...measuredRoof(b), top: b.top };
  roofs.set(b, roof);
  return roof;
}
function measuredRoof(b: Building): Roof {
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
  const tall = b.top - (b.floor ?? b.base);
  const room = Math.min(tall - MIN_WALL, tall * MOST_ROOF);
  const style = styleOf(b);
  const pitch = style.roof === "metal" ? SHEET_PITCH : PITCH;
  const flat = !!style.flat || room < 0.5;
  const gabled = !flat && rect.fill >= RECTANGULAR && n <= 12;
  if (gabled) {
    const rise = Math.min(pitch * depth, room);
    const wing: Wing = { a0: rect.a0, a1: rect.a1, b0: rect.b0, b1: rect.b1, along: true, rise, hip: style.hip ? Math.min(depth / 2, (rect.a1 - rect.a0) / 2 - 0.3) : 0 };
    if (wing.hip < 0.8) wing.hip = 0;
    return { rect, depth, gabled, rise, eaves: b.top - rise, wings: [wing] };
  }
  // an L, a T, a house with its back extension: a pitched roof over each wing of it, meeting as they cross
  const wings = flat || Math.abs(area) / 2 > MOST_WINGED ? [] : wingsOf(b, rect, pitch, room);
  if (wings.length) {
    const rise = Math.max(...wings.map((w) => w.rise));
    return { rect, depth, gabled, rise, eaves: b.top - rise, wings };
  }
  const rise = flat ? 0 : Math.min(pitch * depth, room);
  return { rect, depth, gabled, rise, eaves: b.top - rise / 2, wings };
}

/** A rectangle of a building with a pitched roof of its own, in its footprint rectangle's (a, b): `along`, its ridge
 * runs along a; its ridge `rise` above the eaves, and stopping `hip` metres short of its ends (0: gabled). */
export type Wing = { a0: number; a1: number; b0: number; b1: number; along: boolean; rise: number; hip: number };
const SHEET_PITCH = 0.12; // a sheet-metal roof's: far shallower than slate's
const MOST_WINGED = 600; // square metres: past this an irregular building's roof is flat
const MOST_CUTS = 14;

/** The wings of an irregular footprint: the biggest rectangle that fits in it, then the biggest covering most of
 * what's left, up to five. None where it isn't made of rectangles (a round tower). */
function wingsOf(b: Building, rect: ReturnType<typeof rectangleOf>, pitch: number, room: number): Wing[] {
  const n = b.points.length / 2;
  const [ux, , uz] = rect.u;
  const A = Array.from({ length: n }, (_, i) => b.points[i * 2] * ux + b.points[i * 2 + 1] * uz);
  const B = Array.from({ length: n }, (_, i) => -b.points[i * 2] * uz + b.points[i * 2 + 1] * ux);
  // (only where its walls mostly run square to one another: a round tower isn't wings)
  let square = 0, round = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const da = Math.abs(A[i] - A[j]), db = Math.abs(B[i] - B[j]), l = Math.hypot(da, db);
    round += l;
    if (Math.min(da, db) < 0.2 * l) square += l;
  }
  if (square < 0.7 * round) return [];
  const cuts = (v: number[]) => [...v].sort((p, q) => p - q).filter((x, i, all) => i === 0 || x - all[i - 1] > 0.35);
  const as = cuts(A), bs = cuts(B);
  if (as.length < 2 || bs.length < 2 || as.length > MOST_CUTS || bs.length > MOST_CUTS) return [];
  const within = (a: number, c: number) => {
    let hit = false;
    for (let i = 0, j = n - 1; i < n; j = i++) if (B[i] > c !== B[j] > c && a < A[i] + ((c - B[i]) * (A[j] - A[i])) / (B[j] - B[i])) hit = !hit;
    return hit;
  };
  const cols = as.length - 1, rows = bs.length - 1;
  const full = Array.from({ length: cols }, (_, i) => Array.from({ length: rows }, (_, j) => within((as[i] + as[i + 1]) / 2, (bs[j] + bs[j + 1]) / 2)));
  const done = full.map((c) => c.map(() => false));
  const size = (i: number, j: number) => (as[i + 1] - as[i]) * (bs[j + 1] - bs[j]);
  let total = 0, covered = 0;
  full.forEach((c, i) => c.forEach((f, j) => (total += f ? size(i, j) : 0)));
  const found: [number, number, number, number][] = [];
  while (found.length < 5) {
    let best: [number, number, number, number] | undefined, gain = 0;
    for (let i0 = 0; i0 < cols; i0++)
      for (let j0 = 0; j0 < rows; j0++) {
        let jMost = rows;
        const fresh = new Float64Array(rows);
        for (let i1 = i0; i1 < cols; i1++) {
          let sum = 0;
          for (let j1 = j0; j1 < jMost; j1++) {
            if (!full[i1][j1]) {
              jMost = j1;
              break;
            }
            if (!done[i1][j1]) fresh[j1] += size(i1, j1);
            sum += fresh[j1];
            const wide = Math.min(as[i1 + 1] - as[i0], bs[j1 + 1] - bs[j0]);
            // (what it newly covers, and a little for its size: the wing runs on into the house, not just up to it)
            const worth = sum > 0 ? sum + 0.02 * (as[i1 + 1] - as[i0]) * (bs[j1 + 1] - bs[j0]) : 0;
            if (wide >= 1.8 && worth > gain) (gain = worth), (best = [i0, i1, j0, j1]);
          }
        }
      }
    if (!best) break;
    let fresh = 0;
    for (let i = best[0]; i <= best[1]; i++) for (let j = best[2]; j <= best[3]; j++) if (!done[i][j]) (fresh += size(i, j)), (done[i][j] = true);
    if (fresh < Math.max(3, total * 0.04)) break;
    covered += fresh;
    found.push(best);
  }
  if (covered < total * 0.75) return [];
  return found.map(([i0, i1, j0, j1]) => {
    const w = { a0: as[i0], a1: as[i1 + 1], b0: bs[j0], b1: bs[j1 + 1] };
    const da = w.a1 - w.a0, db = w.b1 - w.b0;
    return { ...w, along: da >= db, rise: Math.min(pitch * Math.min(da, db), room), hip: 0 };
  });
}

/** How high a roof of `wings` stands over (a, c), above the eaves. */
function roofAt(wings: Wing[], a: number, c: number): number {
  let h = 0;
  for (const w of wings) {
    if (a < w.a0 - 0.3 || a > w.a1 + 0.3 || c < w.b0 - 0.3 || c > w.b1 + 0.3) continue;
    const half = (w.along ? w.b1 - w.b0 : w.a1 - w.a0) / 2;
    const across = w.along ? Math.min(c - w.b0, w.b1 - c) : Math.min(a - w.a0, w.a1 - a);
    let up = Math.max(0, Math.min(1, across / half));
    if (w.hip) up = Math.min(up, Math.max(0, (w.along ? Math.min(a - w.a0, w.a1 - a) : Math.min(c - w.b0, w.b1 - c)) / w.hip));
    h = Math.max(h, up * w.rise);
  }
  return h;
}

/**
 * Merged wall and roof geometry for `buildings`, in world coordinates.
 * Walls run from `footing` metres below each building's base up to the roof over them. A rectangular building's
 * roof is gabled or hipped, rising to its measured top with the ridge along its length; an irregular one's has a
 * pitched roof over each wing; the rest are flat, a little below the top.
 * Each vertex carries its colour and its skin (skins.ts). `holes`, if given, says where each building's windows
 * are, to leave open, their reveals turned in; and the near detail's laid too (the shade under the eaves, soffits,
 * gutters and downpipes, chimney pots).
 */
export type WallHole = { wall: number; along: number; w: number; y0: number; y1: number };
/** How far a window is set back from the face of its wall, metres. */
export const RECESS = 0.1;
export function buildBuildingGeometries(
  buildings: Building[],
  footing: number,
  holes?: (b: Building) => WallHole[],
): { walls: THREE.BufferGeometry; roofs: THREE.BufferGeometry; stacks: THREE.BufferGeometry } {
  type Buf = { pos: number[]; nor: number[]; col: number[]; skin: number[] };
  const buf = (): Buf => ({ pos: [], nor: [], col: [], skin: [] });
  const wallBuf = buf(), roofBuf = buf(), stackBuf = buf();
  let base = 0; // (the building's own: what `up` is measured from)
  type Paint = { colour: THREE.Color; skin: number };
  const lay = (to: Buf, p: V, n: V, paint: Paint, shade: number) => {
    to.pos.push(...p);
    to.nor.push(...n);
    to.col.push(paint.colour.r * shade, paint.colour.g * shade, paint.colour.b * shade);
    to.skin.push(paint.skin, p[1] - base);
  };
  const tri = (to: Buf, a: V, b: V, c: V, n: V, paint: Paint, sa = 1, sb = sa, sc = sa) => {
    // wind the triangle so its front face is on the side the normal points to
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const facing = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
    lay(to, a, n, paint, sa);
    if (facing >= 0) lay(to, b, n, paint, sb), lay(to, c, n, paint, sc);
    else lay(to, c, n, paint, sc), lay(to, b, n, paint, sb);
  };
  const quad = (to: Buf, a: V, b: V, c: V, d: V, n: V, paint: Paint, sa = 1, sb = sa, sc = sa, sd = sa) => {
    tri(to, a, b, c, n, paint, sa, sb, sc);
    tri(to, a, c, d, n, paint, sa, sc, sd);
  };
  const skinned = (skin: SkinName, colour: THREE.Color): Paint => ({ skin: skinIndex(skin), colour });
  const near = !!holes;

  for (const b of buildings) {
    base = b.base;
    const style = styleOf(b);
    const colours = buildingColours(b, style);
    const wallPaint = skinned(style.wall, colours.wall);
    const upperPaint = style.upper ? skinned(style.upper.wall, colours.upper) : wallPaint;
    const roofPaint = skinned(style.roof, colours.roof);
    const gutterPaint: Paint = { skin: 0, colour: new THREE.Color(style.gutter) };
    const boardPaint: Paint = { skin: 0, colour: new THREE.Color(style.frame).multiplyScalar(0.92) };
    const n = b.points.length / 2;
    const px = (i: number) => b.points[(i % n) * 2];
    const pz = (i: number) => b.points[(i % n) * 2 + 1];
    let area = 0;
    for (let i = 0; i < n; i++) area += px(i) * pz(i + 1) - px(i + 1) * pz(i);
    const sign = area >= 0 ? 1 : -1;
    const lo = b.base - footing;
    const { rect, eaves, wings } = roofOf(b);
    const { at, u, v } = rect;
    const wallHoles = holes?.(b);

    const canopy = canopySolids(b);
    if (canopy.length) {
      // a roof on posts: its edge from its underside up, its top and underside, and the posts
      const [{ bottom: under, top }, ...posts] = canopy;
      const plain: Paint = { skin: 0, colour: colours.wall };
      for (let i = 0; i < n; i++) {
        const dx = px(i + 1) - px(i), dz = pz(i + 1) - pz(i), len = Math.hypot(dx, dz);
        if (len === 0) continue;
        const normal: V = [(sign * dz) / len, 0, (-sign * dx) / len];
        quad(wallBuf, [px(i), under, pz(i)], [px(i + 1), under, pz(i + 1)], [px(i + 1), top, pz(i + 1)], [px(i), top, pz(i)], normal, plain);
      }
      for (const post of posts) {
        const q = post.points;
        const cx = (q[0] + q[2] + q[4] + q[6]) / 4, cz = (q[1] + q[3] + q[5] + q[7]) / 4;
        for (let k = 0; k < 4; k++) {
          const x0 = q[k * 2], z0 = q[k * 2 + 1], x1 = q[((k + 1) % 4) * 2], z1 = q[((k + 1) % 4) * 2 + 1];
          const mx = (x0 + x1) / 2 - cx, mz = (z0 + z1) / 2 - cz, m = Math.hypot(mx, mz) || 1;
          quad(wallBuf, [x0, lo, z0], [x1, lo, z1], [x1, under, z1], [x0, under, z0], [mx / m, 0, mz / m], plain);
        }
      }
      const contour = Array.from({ length: n }, (_, i) => new THREE.Vector2(px(i), pz(i)));
      for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, [])) {
        const over = (y: number, m: number): V => [contour[m].x, y, contour[m].y];
        tri(roofBuf, over(top, i), over(top, j), over(top, k), [0, 1, 0], { skin: 0, colour: colours.roof });
        tri(roofBuf, over(under, i), over(under, j), over(under, k), [0, -1, 0], { skin: 0, colour: colours.roof });
      }
      continue;
    }

    // where its facing changes, upstairs, and where the shade under its eaves begins
    const split = style.upper ? (b.floor ?? b.base) + UPSTAIRS : Infinity;
    const shadeFrom = near && wings.length ? eaves - EAVES_SHADE : Infinity;
    const shadeAt = (y: number) => (y > shadeFrom ? 1 - 0.42 * Math.min(1, (y - shadeFrom) / EAVES_SHADE) : 1);
    for (let i = 0; i < n; i++) {
      const dx = px(i + 1) - px(i);
      const dz = pz(i + 1) - pz(i);
      const len = Math.hypot(dx, dz);
      if (len === 0) continue;
      const normal: V = [(sign * dz) / len, 0, (-sign * dx) / len];
      // the wall as rectangles along it (s) and up it (y), leaving the window holes open
      const mine = (wallHoles ?? []).filter((h) => h.wall === i).sort((p, q) => p.along - q.along);
      const ux = dx / len;
      const uz = dz / len;
      const on = (s: number, y: number, back = 0): V => [px(i) + ux * s - normal[0] * back, y, pz(i) + uz * s - normal[2] * back];
      const piece = (s0: number, s1: number, y0: number, y1: number) => {
        // (cut where it changes: brick below, render above; and the shade under the eaves)
        const cuts = [y0, ...[split, shadeFrom].filter((y) => y > y0 + 1e-3 && y < y1 - 1e-3).sort((p, q) => p - q), y1];
        for (let k = 0; k + 1 < cuts.length; k++) {
          const c0 = cuts[k], c1 = cuts[k + 1];
          if (c1 - c0 < 1e-3) continue;
          const paint = c0 >= split - 1e-3 ? upperPaint : wallPaint;
          quad(wallBuf, on(s0, c0), on(s1, c0), on(s1, c1), on(s0, c1), normal, paint, shadeAt(c0), shadeAt(c0), shadeAt(c1), shadeAt(c1));
        }
      };
      // strips of it, between one hole's edge and the next, each open where a hole crosses it
      const edges = [0, len, ...mine.flatMap((h) => [h.along - h.w / 2, h.along + h.w / 2])].filter((q) => q >= 0 && q <= len).sort((p, q) => p - q);
      let from = 0;
      for (let k = 1; k < edges.length; k++) {
        const to = edges[k];
        if (to - from < 2e-3) continue;
        const mid = (from + to) / 2;
        let y = lo;
        for (const h of mine.filter((q) => Math.abs(q.along - mid) < q.w / 2).sort((p, q) => p.y0 - q.y0)) {
          piece(from, to, y, Math.min(eaves, h.y0));
          y = Math.max(y, h.y1);
        }
        piece(from, to, y, eaves);
        from = to;
      }
      for (const h of mine) {
        const s0 = Math.max(0, h.along - h.w / 2), s1 = Math.min(len, h.along + h.w / 2), y0 = Math.max(lo, h.y0), y1 = Math.min(eaves, h.y1);
        if (s1 <= s0 || y1 <= y0) continue;
        // the opening's sides, head and sill, turned in to the window, in the wall's own facing
        const paint = y0 >= split - 1e-3 ? upperPaint : wallPaint;
        quad(wallBuf, on(s0, y0), on(s0, y0, RECESS), on(s0, y1, RECESS), on(s0, y1), [ux, 0, uz], paint, 0.9, 0.62, 0.55, 0.8);
        quad(wallBuf, on(s1, y0), on(s1, y0, RECESS), on(s1, y1, RECESS), on(s1, y1), [-ux, 0, -uz], paint, 0.9, 0.62, 0.55, 0.8);
        quad(wallBuf, on(s0, y1), on(s1, y1), on(s1, y1, RECESS), on(s0, y1, RECESS), [0, -1, 0], paint, 0.7, 0.7, 0.45, 0.45);
        quad(wallBuf, on(s0, y0), on(s1, y0), on(s1, y0, RECESS), on(s0, y0, RECESS), [0, 1, 0], paint, 0.9, 0.9, 0.6, 0.6);
      }

      if (near && style.cornice && len > 1) {
        // a stone cornice along its top, and a string course over the ground floor
        const stone: Paint = { skin: skinIndex("concrete"), colour: new THREE.Color(style.dressing) };
        const course = (y0: number, y1: number, out: number) => {
          quad(stackBuf, on(-out, y0, -out), on(len + out, y0, -out), on(len + out, y1, -out), on(-out, y1, -out), normal, stone);
          quad(stackBuf, on(-out, y0, -out), on(len + out, y0, -out), on(len, y0), on(0, y0), [0, -1, 0], stone, 0.5);
          quad(stackBuf, on(-out, y1, -out), on(len + out, y1, -out), on(len, y1), on(0, y1), [0, 1, 0], stone);
        };
        course(eaves - 0.55, eaves - 0.4, 0.1);
        course(eaves - 0.4, eaves - 0.05, 0.24);
        const first = (b.floor ?? b.base) + UPSTAIRS + 0.1;
        if (first + 1 < eaves && style.shop === undefined) course(first, first + 0.18, 0.07);
      }

      // and on up to the roof: a gable, or whatever of the roof stands over this wall
      if (wings.length) {
        const a = (s: number) => (px(i) + ux * s) * u[0] + (pz(i) + uz * s) * u[2];
        const c = (s: number) => (px(i) + ux * s) * v[0] + (pz(i) + uz * s) * v[2];
        const a0 = a(0), da = (a(len) - a0) / len, c0 = c(0), dc = (c(len) - c0) / len;
        const marks = [0, len];
        const mark = (line: number, from: number, d: number) => {
          if (Math.abs(d) < 1e-6) return;
          const s = (line - from) / d;
          if (s > 0.01 && s < len - 0.01) marks.push(s);
        };
        for (const w of wings) {
          for (const l of [w.a0 - 0.3, w.a0, w.a1, w.a1 + 0.3, (w.a0 + w.a1) / 2]) mark(l, a0, da);
          for (const l of [w.b0 - 0.3, w.b0, w.b1, w.b1 + 0.3, (w.b0 + w.b1) / 2]) mark(l, c0, dc);
        }
        marks.sort((p, q) => p - q);
        for (let k = 0; k + 1 < marks.length; k++) {
          const s0 = marks[k], s1 = marks[k + 1];
          if (s1 - s0 < 1e-3) continue;
          const h0 = roofAt(wings, a(s0 + 1e-4), c(s0 + 1e-4)), h1 = roofAt(wings, a(s1 - 1e-4), c(s1 - 1e-4));
          if (h0 < 0.02 && h1 < 0.02) continue;
          const paint = eaves >= split - 1e-3 ? upperPaint : wallPaint;
          if (h0 >= 1e-3) tri(wallBuf, on(s0, eaves), on(s1, eaves + h1), on(s0, eaves + h0), normal, paint, 1, near ? 0.72 : 1, near ? 0.72 : 1);
          if (h1 >= 1e-3) tri(wallBuf, on(s0, eaves), on(s1, eaves), on(s1, eaves + h1), normal, paint, 1, 1, near ? 0.72 : 1);
        }
      }
    }

    if (wings.length) {
      for (const w of wings) roofWing(w);
      if (!roofOf(b).gabled) cap(eaves - 0.02);
    } else cap(style.flat && b.top - eaves < 1e-6 && near ? eaves - PARAPET : eaves);

    /** A flat roof over the whole footprint, at `y`. */
    function cap(y: number) {
      const contour = Array.from({ length: n }, (_, i) => new THREE.Vector2(px(i), pz(i)));
      const paint = wings.length ? roofPaint : skinned("felt", colours.roof);
      for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, []))
        tri(roofBuf, [contour[i].x, y, contour[i].y], [contour[j].x, y, contour[j].y], [contour[k].x, y, contour[k].y], [0, 1, 0], paint);
      if (y === eaves || !style.flat) return;
      // the parapet's inside face, and its coping
      const coping: Paint = { skin: 0, colour: new THREE.Color(style.dressing) };
      for (let i = 0; i < n; i++) {
        const dx = px(i + 1) - px(i), dz = pz(i + 1) - pz(i), len = Math.hypot(dx, dz);
        if (len < 0.3) continue;
        const nx = (sign * dz) / len, nz = (-sign * dx) / len;
        const q = (s: number, y1: number, out: number): V => [px(i) + (dx / len) * s + nx * out, y1, pz(i) + (dz / len) * s + nz * out];
        quad(stackBuf, q(0, y, -0.25), q(len, y, -0.25), q(len, eaves, -0.25), q(0, eaves, -0.25), [-nx, 0, -nz], wallPaint, 0.8);
        quad(stackBuf, q(0, eaves + 0.05, -0.28), q(len, eaves + 0.05, -0.28), q(len, eaves + 0.05, 0.05), q(0, eaves + 0.05, 0.05), [0, 1, 0], coping);
        quad(stackBuf, q(0, eaves - 0.04, 0.05), q(len, eaves - 0.04, 0.05), q(len, eaves + 0.05, 0.05), q(0, eaves + 0.05, 0.05), [nx, 0, nz], coping);
      }
    }

    /** One wing's pitched roof, overhanging its walls; near, its edges, soffits and gutters, and the stack. */
    function roofWing(w: Wing) {
      // (l along its ridge, c across it)
      const l0 = w.along ? w.a0 : w.b0, l1 = w.along ? w.a1 : w.b1;
      const c0 = w.along ? w.b0 : w.a0, c1 = w.along ? w.b1 : w.a1;
      const p = (l: number, c: number, y: number): V => (w.along ? at(l, c, y) : at(c, l, y));
      const L: V = w.along ? u : v, C: V = w.along ? v : u;
      const back = (q: V): V => [-q[0], 0, -q[2]];
      const mid = (c0 + c1) / 2, ridge = eaves + w.rise;
      const slope = w.rise / ((c1 - c0) / 2);
      const drop = OVERHANG * slope, hipped = w.hip > 0;
      const endSlope = hipped ? w.rise / w.hip : 0, endOut = hipped ? drop / endSlope : OVERHANG;
      const r0 = hipped ? l0 + w.hip : l0 - OVERHANG, r1 = hipped ? l1 - w.hip : l1 + OVERHANG;
      const thick = 0.07;
      // the gable under each end, just inside it: the mapped wall there may stand a little in from the roof's end, or
      // askew to it, and left a hole you saw the sky through
      if (!hipped)
        for (const [l, face] of [[l0 + 0.02, back(L)], [l1 - 0.02, L]] as [number, V][])
          tri(wallBuf, p(l, c0, eaves), p(l, c1, eaves), p(l, mid, ridge), face, eaves >= split - 1e-3 ? upperPaint : wallPaint);
      for (const side of [-1, 1]) {
        const edge = side < 0 ? c0 - OVERHANG : c1 + OVERHANG, wall = side < 0 ? c0 : c1;
        const len = Math.hypot(slope, 1);
        const normal: V = [(C[0] * side * slope) / len, 1 / len, (C[2] * side * slope) / len];
        const y = eaves - drop;
        const e0 = p(l0 - endOut, edge, y), e1 = p(l1 + endOut, edge, y);
        const top0 = p(r0, mid, ridge), top1 = p(r1, mid, ridge);
        tri(roofBuf, e0, e1, top1, normal, roofPaint);
        tri(roofBuf, e0, top1, top0, normal, roofPaint);
        if (!near) continue;
        const out: V = side < 0 ? back(C) : C;
        // the board along the eaves, the soffit behind it, and the gutter hung on it
        quad(stackBuf, p(l0 - endOut, edge, y - 0.16), p(l1 + endOut, edge, y - 0.16), e1, e0, out, boardPaint, 0.9);
        quad(stackBuf, p(l0 - endOut, edge, y - 0.16), p(l1 + endOut, edge, y - 0.16), p(l1 + endOut, wall - side * 0.6, y - 0.16), p(l0 - endOut, wall - side * 0.6, y - 0.16), [0, -1, 0], boardPaint, 0.55);
        const g0 = edge + side * 0.1, gy = y - 0.03;
        quad(stackBuf, p(l0 - endOut, g0, gy - 0.09), p(l1 + endOut, g0, gy - 0.09), p(l1 + endOut, g0, gy), p(l0 - endOut, g0, gy), out, gutterPaint);
        quad(stackBuf, p(l0 - endOut, g0, gy - 0.09), p(l1 + endOut, g0, gy - 0.09), p(l1 + endOut, edge, gy - 0.09), p(l0 - endOut, edge, gy - 0.09), [0, -1, 0], gutterPaint, 0.7);
        quad(stackBuf, p(l0 - endOut, g0, gy), p(l1 + endOut, g0, gy), p(l1 + endOut, edge, gy), p(l0 - endOut, edge, gy), [0, 1, 0], gutterPaint, 0.5);
        if (!hipped)
          for (const [l, face] of [[l0 - OVERHANG, back(L)], [l1 + OVERHANG, L]] as [number, V][]) {
            // the barge board up each verge
            quad(stackBuf, p(l, edge, y - 0.14), p(l, mid, ridge - 0.14), p(l, mid, ridge + thick * 0.2), p(l, edge, y + thick * 0.2), face, boardPaint, 0.9);
            const inner = l === l0 - OVERHANG ? l0 + 0.1 : l1 - 0.1;
            quad(stackBuf, p(l, edge, y - 0.14), p(l, mid, ridge - 0.14), p(inner, mid, ridge - 0.14), p(inner, edge, y - 0.14), [0, -1, 0], boardPaint, 0.5);
          }
      }
      if (hipped)
        for (const end of [-1, 1]) {
          const l = end < 0 ? l0 - endOut : l1 + endOut, r = end < 0 ? r0 : r1;
          const len = Math.hypot(endSlope, 1);
          const face: V = end < 0 ? back(L) : L;
          const y = eaves - drop;
          tri(roofBuf, p(l, c0 - OVERHANG, y), p(l, c1 + OVERHANG, y), p(r, mid, ridge), [(face[0] * endSlope) / len, 1 / len, (face[2] * endSlope) / len], roofPaint);
          if (!near) continue;
          quad(stackBuf, p(l, c0 - OVERHANG, y - 0.16), p(l, c1 + OVERHANG, y - 0.16), p(l, c1 + OVERHANG, y), p(l, c0 - OVERHANG, y), face, boardPaint, 0.9);
          quad(stackBuf, p(l, c0 - OVERHANG, y - 0.16), p(l, c1 + OVERHANG, y - 0.16), p(end < 0 ? l0 : l1, c1 + OVERHANG, y - 0.16), p(end < 0 ? l0 : l1, c0 - OVERHANG, y - 0.16), [0, -1, 0], boardPaint, 0.55);
        }
      if (near) {
        // the ridge tiles: a low cap along the top
        const tile: Paint = { skin: 0, colour: colours.roof };
        for (const side of [-1, 1]) {
          const k = Math.hypot(slope, 1);
          quad(stackBuf, p(r0, mid + side * 0.13, ridge - 0.13 * slope + 0.05), p(r1, mid + side * 0.13, ridge - 0.13 * slope + 0.05), p(r1, mid, ridge + 0.07), p(r0, mid, ridge + 0.07), [(C[0] * side * slope) / k, 1 / k, (C[2] * side * slope) / k], tile, 0.8);
        }
        // a downpipe at one corner, down to the ground
        if (w === wings[0] && b.top - b.base > 4) {
          const x = c1 + 0.07, l = l1 - 0.3;
          for (const [dl, dc, face] of [[0, 0.05, C], [-0.05, 0, back(L)], [0.05, 0, L]] as [number, number, V][])
            quad(stackBuf, p(l + dl - (dc ? 0.05 : 0), x + dc - (dl ? 0.05 : 0), b.base - 0.5), p(l + dl + (dc ? 0.05 : 0), x + dc + (dl ? 0.05 : 0), b.base - 0.5), p(l + dl + (dc ? 0.05 : 0), x + dc + (dl ? 0.05 : 0), eaves - 0.1), p(l + dl - (dc ? 0.05 : 0), x + dc - (dl ? 0.05 : 0), eaves - 0.1), face, gutterPaint);
        }
      }
      // a house's chimney stack, on the ridge at one end (a row's houses each with their own)
      if (w !== wings[0] || !style.chimney) return;
      const stone = /^stone/.test(style.wall), rendered = !stone && !/^brick/.test(style.wall);
      const stackPaint = near && rendered ? skinned("pebbledash", colours.wall) : style.upper ? wallPaint : skinned(style.wall, colours.wall);
      const c = (hipped ? r1 : l1) - STACK.along / 2 - 0.15;
      const y0 = ridge - w.rise * 0.5, y1 = ridge + STACK.above;
      const block = (l: number, m: number, hl: number, hc: number, from: number, to: number, paint: Paint, s = 1) => {
        const q = (dl: number, dc: number, y: number) => p(l + dl, m + dc, y);
        quad(stackBuf, q(-hl, -hc, from), q(-hl, hc, from), q(-hl, hc, to), q(-hl, -hc, to), back(L), paint, s);
        quad(stackBuf, q(hl, -hc, from), q(hl, hc, from), q(hl, hc, to), q(hl, -hc, to), L, paint, s);
        quad(stackBuf, q(-hl, -hc, from), q(hl, -hc, from), q(hl, -hc, to), q(-hl, -hc, to), back(C), paint, s);
        quad(stackBuf, q(-hl, hc, from), q(hl, hc, from), q(hl, hc, to), q(-hl, hc, to), C, paint, s);
        quad(stackBuf, q(-hl, -hc, to), q(hl, -hc, to), q(hl, hc, to), q(-hl, hc, to), [0, 1, 0], paint, s * 0.9);
      };
      const ha = STACK.along / 2, hb = STACK.across / 2;
      block(c, mid, ha, hb, y0, y1, stackPaint);
      if (!near) return;
      block(c, mid, ha + 0.05, hb + 0.05, y1 - 0.24, y1 - 0.08, stackPaint, 0.95); // its oversailing course
      const pot: Paint = { skin: 0, colour: new THREE.Color(hashed(b.id, 7) < 0.7 ? 0xa8674a : 0xb9a888) };
      for (const m of [-0.2, 0.2]) {
        const r = 0.1, top = y1 + 0.34;
        for (let k = 0; k < 6; k++) {
          const t0 = (k / 6) * Math.PI * 2, t1 = ((k + 1) / 6) * Math.PI * 2, tm = (t0 + t1) / 2;
          const q = (t: number, y: number, s: number) => p(c + Math.cos(t) * r * s, mid + m + Math.sin(t) * r * s, y);
          const face: V = [L[0] * Math.cos(tm) + C[0] * Math.sin(tm), 0, L[2] * Math.cos(tm) + C[2] * Math.sin(tm)];
          quad(stackBuf, q(t0, y1, 1.1), q(t1, y1, 1.1), q(t1, top, 0.85), q(t0, top, 0.85), face, pot);
          tri(stackBuf, q(t0, top, 0.85), q(t1, top, 0.85), p(c, mid + m, top), [0, 1, 0], pot, 0.15);
        }
      }
    }
  }
  const made = (g: Buf) => geometry(g.pos, g.nor, g.col, g.skin);
  return { walls: made(wallBuf), roofs: made(roofBuf), stacks: made(stackBuf) };
}
const UPSTAIRS = 2.75; // metres above its floor: where a house's upstairs facing begins
const EAVES_SHADE = 0.45; // metres of wall under the eaves in their shade
const PARAPET = 0.35; // metres a flat roof lies below the top of the walls round it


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
