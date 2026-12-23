import * as THREE from "three";
import { WHEELBASE } from "./car";

// The hatchback's bodywork as lofted surfaces, in life-size metres (a Micra's 3.8 x 1.67 x 1.5 m), origin on the
// ground under the middle of the car, the nose along -Z. The lower body is a ring of cross-sections from nose to
// tail, rounded at the shoulders and in plan at the ends, with wheel wells; hollow over the cabin, open from the
// beltline up. The glasshouse is a second loft on the beltline: windscreen, side windows and hatch glass, with the
// pillars and the roof cut from the same surface (so they sit in it, not on it).

/** The body's ends, either way from the middle (the bumpers stand 1.5 cm proud of them). */
export const BODY_HALF_LENGTH = 1.895;
export const BODY_HALF_WIDTH = 0.835;
export const END = 1.6; // past this, either way, the ends round off in plan
const ROUND = 3; // how square the ends are in plan (a superellipse's power)
const ARCH_R = 0.37; // the wheel arches' radius, round a 0.29 m tyre
const ARCH_Y = 0.27; // (their centres, a little under the axles: they run down to the sills)
const WELL_X = 0.57; // the wells' inner walls (the tyres' inner faces at 0.65)
const SHOULDER = 0.07; // the shoulders' rounding
/** Along the car: the windscreen's foot and top, the B pillar, the side glass's end, the hatch glass's top and foot. */
export const WS0 = -0.8, WS1 = -0.06, B0 = 0.36, B1 = 0.46, C0 = 1.02, H0 = 1.32, H1 = 1.7;
const TUMBLE = 0.42; // the side glass's lean in, per metre up
const FOOT_IN = 0.025, FOOT_DOWN = 0.04; // the glass's foot, in and down from the shoulder's outer edge (under it)
/** How far the glass lies inside the pillars' faces, and how deep the pillars and the roof are. */
const GLASS_IN = 0.008, PILLAR = 0.03;

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A smooth curve through `pts` (along z, sorted), held flat past its ends. */
function curve(pts: [number, number][]): (z: number) => number {
  const n = pts.length;
  const slope = (i: number) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    return (b[1] - a[1]) / (b[0] - a[0]);
  };
  return (z) => {
    if (z <= pts[0][0]) return pts[0][1];
    if (z >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (z > pts[i + 1][0]) i++;
    const [z0, y0] = pts[i], [z1, y1] = pts[i + 1];
    const h = z1 - z0, t = (z - z0) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * slope(i) + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * slope(i + 1);
  };
}

/** The body's top at its sides (the bonnet's edges, the beltline, the tail), rising to the back. */
const belt = curve([[-1.88, 0.71], [-1.7, 0.77], [-1.3, 0.85], [-0.8, 0.93], [0, 0.975], [0.8, 1.0], [1.6, 1.03], [1.88, 1.03]]);
/** How much higher the top is in the middle than at its sides. */
const crown = curve([[-1.88, 0.02], [-1.3, 0.04], [-0.8, 0.04], [1.6, 0.02], [1.88, 0.015]]);
/** The underside. */
const floorY = curve([[-1.88, 0.28], [-1.6, 0.23], [-1.2, 0.22], [1.6, 0.22], [1.88, 0.3]]);
/** How far forward (back) the nose (tail) reaches at height y: furthest at the bumper, rounded back above and below. */
const noseAt = (y: number) => BODY_HALF_LENGTH - 0.13 * smooth(0.45, 0.76, y) ** 1.5 - 0.04 * smooth(0.3, 0.2, y);
const tailAt = (y: number) => BODY_HALF_LENGTH - 0.09 * smooth(0.62, 1.04, y) ** 1.5 - 0.05 * smooth(0.32, 0.22, y);
/** The sides' half-width at height y: widest a little over the axles, tucked under at the sill, in at the shoulder. */
const sideX = (y: number, floor: number) => BODY_HALF_WIDTH * (1 - 0.26 * (y - 0.6) ** 2 - 0.04 * Math.max(0, 1 - (y - floor) / 0.09) ** 2);
/** How far along a section's side each point is, sill to shoulder. */
const SIDE_T = [0, 0.06, 0.18, 0.32, 0.46, 0.6, 0.72, 0.84, 1];
/** The points of a half section (the right), from the bottom's middle out, up the side, over the shoulder to the top's. */
export const SECTION_POINTS = 3 + SIDE_T.length + 3 + 3;
/** Which of them: the side's first, the shoulder's start (the side's last), the shoulder's end. */
export const SIDE_K = 3, SHOULDER_K = 3 + SIDE_T.length - 1, TOP_K = SHOULDER_K + 3;

/** The body's half section at z (before its ends are rounded: `place`); in an arch, its well cut up into it. */
function section(z: number, arch: boolean): [number, number][] {
  const floor = floorY(z), top = belt(z), cr = crown(z);
  const dz = Math.min(Math.abs(z + WHEELBASE / 2), Math.abs(z - WHEELBASE / 2));
  const well = arch && dz <= ARCH_R ? Math.max(floor, ARCH_Y + Math.sqrt(ARCH_R * ARCH_R - dz * dz)) : floor;
  const pts: [number, number][] = [[0, floor], [WELL_X, floor], [WELL_X, well]];
  const ys = top - SHOULDER;
  for (const t of SIDE_T) {
    const y = well + (ys - well) * t;
    pts.push([sideX(y, floor), y]);
  }
  const [ax, ay] = pts[pts.length - 1];
  const topAt = (x: number) => top + cr * (1 - (x / ax) ** 2);
  const c: [number, number] = [ax - 0.012, top], e: [number, number] = [ax - SHOULDER, topAt(ax - SHOULDER)];
  for (const t of [1 / 3, 2 / 3, 1]) {
    const u = 1 - t;
    pts.push([u * u * ax + 2 * u * t * c[0] + t * t * e[0], u * u * ay + 2 * u * t * c[1] + t * t * e[1]]);
  }
  for (const j of [1, 2, 3]) {
    const x = e[0] * (1 - j / 3);
    pts.push([x, topAt(x)]);
  }
  return pts;
}

/** How far a section at z is drawn in at the rounded ends (1 in the middle, 0 at the very nose and tail). */
export const inAt = (z: number) => {
  const a = Math.abs(z);
  if (a <= END) return 1;
  const u = Math.min(1, (a - END) / (BODY_HALF_LENGTH - END));
  return Math.pow(Math.max(0, 1 - u ** ROUND), 1 / ROUND);
};

/** A point of the section at z, the ends rounded in plan and the nose and tail shaped in height. */
function place(z: number, x: number, y: number): THREE.Vector3 {
  const a = Math.abs(z);
  if (a <= END) return new THREE.Vector3(x, y, z);
  const u = Math.min(1, (a - END) / (BODY_HALF_LENGTH - END));
  const tip = z < 0 ? noseAt(y) : tailAt(y);
  return new THREE.Vector3(x * inAt(z), y, Math.sign(z) * (END + (tip - END) * u));
}

/** The body's sections along the car, nose to tail: dense at the rounded ends and round each arch. */
export type Station = { z: number; arch: boolean };
export function stations(): Station[] {
  const out: Station[] = [];
  const ends = [0, 0.2, 0.42, 0.62, 0.77, 0.88, 0.95, 0.985]; // (how far the section is drawn in: inAt)
  const endZ = (f: number) => END + Math.pow(1 - f ** ROUND, 1 / ROUND) * (BODY_HALF_LENGTH - END);
  for (const f of ends) out.push({ z: -endZ(f), arch: false });
  const arch = (c: number) => {
    out.push({ z: c - ARCH_R, arch: false });
    for (let k = 0; k <= 10; k++) out.push({ z: c - ARCH_R * Math.cos((Math.PI * k) / 10), arch: true });
    out.push({ z: c + ARCH_R, arch: false });
  };
  out.push({ z: -END, arch: false });
  arch(-WHEELBASE / 2);
  for (const z of [WS0, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6]) out.push({ z, arch: false });
  arch(WHEELBASE / 2);
  out.push({ z: END, arch: false });
  for (const f of [...ends].reverse()) if (Math.abs(endZ(f) - H1) > 0.02) out.push({ z: endZ(f), arch: false });
  out.push({ z: H1, arch: false });
  return out.sort((a, b) => a.z - b.z); // (stable: each arch's two stations at its ends in the order pushed)
}

/** A grid of points (rows along the car, columns round a half section) with their normals, for building on. */
export type Grid = { at: THREE.Vector3[][]; normal: THREE.Vector3[][]; z: number[] };

/** Builds a BufferGeometry from quads and triangles, its normals given or worked out. */
export class Builder {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  colour = new THREE.Color(0xffffff);
  vertex(p: THREE.Vector3, n?: THREE.Vector3): number {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n?.x ?? 0, n?.y ?? 0, n?.z ?? 0);
    this.col.push(this.colour.r, this.colour.g, this.colour.b);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) {
    this.idx.push(a, b, c);
  }
  /** A quad a b c d, wound so it faces the way (b - a) x (d - a) points. */
  quad(a: number, b: number, c: number, d: number) {
    this.idx.push(a, b, d, b, c, d);
  }
  /** A flat quad of four points, facing `towards`, its own normal. */
  flat(p: THREE.Vector3[], towards?: THREE.Vector3) {
    const n = new THREE.Vector3().crossVectors(p[1].clone().sub(p[0]), p[3].clone().sub(p[0])).normalize();
    if (towards && n.dot(towards) < 0) {
      p = [p[0], p[3], p[2], p[1]];
      n.negate();
    }
    const v = p.map((q) => this.vertex(q, n));
    this.quad(v[0], v[1], v[2], v[3]);
  }
  /** A fan of triangles from `centre` round `ring` (in order), all facing `n`. */
  fan(centre: THREE.Vector3, ring: THREE.Vector3[], n: THREE.Vector3) {
    const c = this.vertex(centre, n);
    const ids = ring.map((p) => this.vertex(p, n));
    for (let k = 0; k + 1 < ring.length; k++) {
      const f = new THREE.Vector3().crossVectors(ring[k].clone().sub(centre), ring[k + 1].clone().sub(centre));
      if (f.dot(n) >= 0) this.tri(c, ids[k], ids[k + 1]);
      else this.tri(c, ids[k + 1], ids[k]);
    }
  }
  /** Another geometry, in this one's colour (or its own). */
  add(g: THREE.BufferGeometry) {
    const p = g.getAttribute("position"), n = g.getAttribute("normal"), c = g.getAttribute("color");
    const base = this.pos.length / 3;
    for (let k = 0; k < p.count; k++) {
      this.pos.push(p.getX(k), p.getY(k), p.getZ(k));
      this.nor.push(n.getX(k), n.getY(k), n.getZ(k));
      // (its own colours, if it has them)
      if (c) this.col.push(c.getX(k), c.getY(k), c.getZ(k));
      else this.col.push(this.colour.r, this.colour.g, this.colour.b);
    }
    const i = g.getIndex();
    if (i) for (let k = 0; k < i.count; k++) this.idx.push(base + i.getX(k));
    else for (let k = 0; k < p.count; k++) this.idx.push(base + k);
  }
  geometry(colours = false, normals = false): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    if (colours) g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    if (normals) g.computeVertexNormals();
    return g;
  }
}

/** Normals shared where points coincide (the rounded ends close on a line down the middle). */
function weldNormals(g: THREE.BufferGeometry) {
  const p = g.getAttribute("position"), n = g.getAttribute("normal");
  const by = new Map<string, number[]>();
  for (let k = 0; k < p.count; k++) {
    const key = `${p.getX(k).toFixed(5)},${p.getY(k).toFixed(5)},${p.getZ(k).toFixed(5)}`;
    (by.get(key) ?? by.set(key, []).get(key)!).push(k);
  }
  const v = new THREE.Vector3();
  for (const ks of by.values()) {
    if (ks.length < 2) continue;
    v.set(0, 0, 0);
    for (const k of ks) v.add(new THREE.Vector3(n.getX(k), n.getY(k), n.getZ(k)));
    v.normalize();
    for (const k of ks) n.setXYZ(k, v.x, v.y, v.z);
  }
}

/** The lower body's grid, its right half: each station's section, placed, and the smoothed normals. */
let lower: Grid | undefined;
export function lowerGrid(): Grid {
  if (lower) return lower;
  const st = stations();
  const at = st.map((s) => section(s.z, s.arch).map(([x, y]) => place(s.z, x, y)));
  // the normals from the whole closed body, both halves (so they're right down the middle)
  const b = new Builder();
  const N = SECTION_POINTS, ring = 2 * N - 2;
  const ids = at.map((row) => {
    const right = row.map((p) => b.vertex(p));
    const left = row.slice(1, N - 1).reverse().map((p) => b.vertex(new THREE.Vector3(-p.x, p.y, p.z)));
    return [...right, ...left];
  });
  for (let i = 0; i + 1 < at.length; i++) for (let j = 0; j < ring; j++) b.quad(ids[i][j], ids[i][(j + 1) % ring], ids[i + 1][(j + 1) % ring], ids[i + 1][j]);
  const g = b.geometry(false, true);
  weldNormals(g);
  const n = g.getAttribute("normal");
  const normal = ids.map((row) => row.slice(0, N).map((k) => new THREE.Vector3(n.getX(k), n.getY(k), n.getZ(k))));
  lower = { at, normal, z: st.map((s) => s.z) };
  return lower;
}

const mirror = (p: THREE.Vector3) => new THREE.Vector3(-p.x, p.y, p.z);

/**
 * Quads of `grid` (rows i0..i1, columns k0..k1, both halves), pushed `off` along its normals, facing out (or in, if
 * `inward`), with walls round their edges back to the surface (none along the middle, where the halves meet) and
 * along `skip`'s quads left out.
 */
export function patch(b: Builder, grid: Grid, i0: number, i1: number, k0: number, k1: number, off: number, opts: { inward?: boolean; walls?: boolean; skip?: (i: number, k: number) => boolean } = {}) {
  const { inward = false, walls = true, skip } = opts;
  for (const side of [1, -1]) {
    const pt = (i: number, k: number, o: number) => {
      const p = grid.at[i][k].clone().addScaledVector(grid.normal[i][k], o);
      return side > 0 ? p : mirror(p);
    };
    const nm = (i: number, k: number) => (side > 0 ? grid.normal[i][k].clone() : mirror(grid.normal[i][k]));
    const v = new Map<string, number>();
    const id = (i: number, k: number) => {
      const key = `${i},${k}`;
      let n = v.get(key);
      if (n === undefined) {
        n = b.vertex(pt(i, k, off), inward ? nm(i, k).negate() : nm(i, k));
        v.set(key, n);
      }
      return n;
    };
    const has = (i: number, k: number) => i >= i0 && i < i1 && k >= k0 && k < k1 && !skip?.(i, k);
    for (let i = i0; i < i1; i++)
      for (let k = k0; k < k1; k++) {
        if (!has(i, k)) continue;
        // (the right half's columns run round the section the other way to the left's, seen from outside)
        const [a, c] = side > 0 === !inward ? [[i, k], [i, k + 1]] : [[i, k + 1], [i, k]];
        b.quad(id(a[0], a[1]), id(c[0], c[1]), id(i + 1, c[1]), id(i + 1, a[1]));
      }
    if (!walls || off === 0) continue;
    // a wall along each edge between a quad of the patch and none: from the surface out to the patch
    const wall = (p: [number, number], q: [number, number], inside: THREE.Vector3) => {
      if (pt(p[0], p[1], 0).x === 0 && pt(q[0], q[1], 0).x === 0) return; // (down the middle)
      const ps = [pt(p[0], p[1], 0), pt(q[0], q[1], 0), pt(q[0], q[1], off), pt(p[0], p[1], off)];
      const mid = ps[0].clone().add(ps[1]).multiplyScalar(0.5);
      b.flat(ps, mid.sub(inside));
    };
    const centre = (i: number, k: number) => pt(i, k, 0).add(pt(i + 1, k + 1, 0)).multiplyScalar(0.5);
    for (let i = i0; i < i1; i++)
      for (let k = k0; k < k1; k++) {
        if (!has(i, k)) continue;
        const c = centre(i, k);
        if (!has(i - 1, k)) wall([i, k], [i, k + 1], c);
        if (!has(i + 1, k)) wall([i + 1, k], [i + 1, k + 1], c);
        if (!has(i, k - 1)) wall([i, k], [i + 1, k], c);
        if (!has(i, k + 1)) wall([i, k + 1], [i + 1, k + 1], c);
      }
  }
}

/** The rows of the lower body's grid at or past z0 and before z1 (so i0..i1 for `patch`). */
export function rows(z0: number, z1: number): [number, number] {
  const z = lowerGrid().z;
  let i0 = z.findIndex((v) => v >= z0 - 1e-9);
  let i1 = z.length - 1;
  while (i1 > 0 && z[i1] > z1 + 1e-9) i1--;
  if (i0 < 0) i0 = z.length - 1;
  return [i0, i1];
}

/** The lower body: closed under, round its ends and over its bonnet and tail, open from the beltline over the cabin. */
function lowerBody(b: Builder) {
  const g = lowerGrid();
  const [c0, c1] = rows(WS0, H1);
  patch(b, g, 0, g.z.length - 1, 0, SECTION_POINTS - 1, 0, { skip: (i, k) => k >= TOP_K && i >= c0 && i < c1 });
}

/** The glasshouse's half section at z, foot (on the beltline, under the shoulder) to the roof's middle. */
const GLASS_POINTS = 9;
const edgeY = curve([[WS0, 0.89], [-0.6, 1.07], [-0.3, 1.29], [WS1, 1.425], [0.5, 1.465], [1.1, 1.445], [H0, 1.41], [1.5, 1.24], [H1, 0.99]]);
const roofCrown = curve([[WS0, 0.04], [-0.3, 0.07], [0.3, 0.05], [H0, 0.05], [H1, 0.022]]);
function glassSection(z: number): [number, number][] {
  const sec = section(z, false);
  const [ax] = sec[SHOULDER_K];
  const xg = (ax - FOOT_IN) * inAt(z), fy = belt(z) - FOOT_DOWN;
  const ye = z <= WS0 + 1e-6 || z >= H1 - 1e-6 ? fy : Math.max(fy, edgeY(z));
  const re = Math.min(0.06, (ye - fy) / 2);
  const sx = (y: number) => xg - (y - fy) * TUMBLE;
  const xt = sx(ye);
  // (the crown at the windscreen's foot and the hatch's is the body's own, so the glass's foot follows the body's top)
  const cr = z <= WS0 + 1e-6 ? crown(WS0) : z >= H1 - 1e-6 ? crown(H1) : roofCrown(z);
  const topAt = (x: number) => ye + cr * (1 - (x / xt) ** 2);
  const s0: [number, number] = [sx(ye - re), ye - re], corner: [number, number] = [xt, ye], e: [number, number] = [xt - re, topAt(xt - re)];
  const pts: [number, number][] = [[xg, fy], [sx((fy + ye - re) / 2), (fy + ye - re) / 2], s0];
  pts.push([0.25 * s0[0] + 0.5 * corner[0] + 0.25 * e[0], 0.25 * s0[1] + 0.5 * corner[1] + 0.25 * e[1]], e);
  for (const j of [1, 2, 3, 4]) {
    const x = e[0] * (1 - j / 4);
    pts.push([x, topAt(x)]);
  }
  // (at the windscreen's foot and the hatch's the section is only its foot: the top along the body's)
  if (ye === fy) return pts.map(([x], k) => (k < 5 ? [xg, fy] : [x, fy + cr * (1 - (x / xg) ** 2)]));
  return pts;
}
const GLASS_Z = [WS0, -0.7, -0.58, -0.44, -0.3, -0.17, WS1, 0.1, B0, B1, 0.75, C0, 1.18, H0, 1.42, 1.51, 1.61, H1];

let upper: Grid | undefined;
function glassGrid(): Grid {
  if (upper) return upper;
  const at = GLASS_Z.map((z) => {
    const sec = glassSection(z);
    const zz = place(z, sec[0][0], sec[0][1]).z; // (in the tail's rounding, where the body's beltline is there)
    return sec.map(([x, y]) => new THREE.Vector3(x, y, zz));
  });
  const b = new Builder();
  const ids = at.map((row) => [...row.slice(0, GLASS_POINTS - 1).map((p) => b.vertex(mirror(p))), ...row.slice().reverse().map((p) => b.vertex(p))]);
  for (let i = 0; i + 1 < at.length; i++) for (let j = 0; j + 1 < ids[i].length; j++) b.quad(ids[i][j], ids[i + 1][j], ids[i + 1][j + 1], ids[i][j + 1]);
  const g = b.geometry(false, true);
  weldNormals(g);
  const n = g.getAttribute("normal");
  const normal = ids.map((row) => row.slice(GLASS_POINTS - 1).reverse().map((k) => new THREE.Vector3(n.getX(k), n.getY(k), n.getZ(k))));
  upper = { at, normal, z: GLASS_Z };
  return upper;
}

/** What each quad of the glasshouse is: glass, or painted (pillars, roof). Rows i (along), columns k (round, foot up). */
function isGlass(i: number, k: number): boolean {
  const z0 = GLASS_Z[i], z1 = GLASS_Z[i + 1];
  if (k >= 4) return z1 <= WS1 + 1e-9 || z0 >= H0 - 1e-9; // the windscreen and the hatch's glass; the roof between
  if (k >= 2) return false; // the edge round the roof: the A pillars, the rails over the doors, the hatch's pillars
  return z1 <= B0 + 1e-9 || (z0 >= B1 - 1e-9 && z1 <= C0 + 1e-9); // the doors' glass; the B and C pillars
}

/** The glasshouse's painted parts (pillars, roof) and the walls at their edges, where the glass meets them. */
function glasshouse(b: Builder, glass: boolean) {
  const g = glassGrid();
  const rowsN = GLASS_Z.length - 1, cols = GLASS_POINTS - 1;
  if (glass) {
    patch(b, g, 0, rowsN, 0, cols, -GLASS_IN, { walls: false, skip: (i, k) => !isGlass(i, k) });
    return;
  }
  patch(b, g, 0, rowsN, 0, cols, 0, { skip: (i, k) => isGlass(i, k) });
  // the pillars' and the roof's edges: walls from their faces in, behind the glass
  for (const side of [1, -1]) {
    const pt = (i: number, k: number, o: number) => {
      const p = g.at[i][k].clone().addScaledVector(g.normal[i][k], o);
      return side > 0 ? p : mirror(p);
    };
    const wall = (p: [number, number], q: [number, number], glassAt: THREE.Vector3) => {
      const ps = [pt(p[0], p[1], 0), pt(q[0], q[1], 0), pt(q[0], q[1], -PILLAR), pt(p[0], p[1], -PILLAR)];
      b.flat(ps, glassAt.sub(ps[0].clone().add(ps[1]).multiplyScalar(0.5)));
    };
    const centre = (i: number, k: number) => pt(i, k, 0).add(pt(i + 1, k + 1, 0)).multiplyScalar(0.5);
    for (let i = 0; i < rowsN; i++)
      for (let k = 0; k < cols; k++) {
        if (isGlass(i, k)) continue;
        if (i > 0 && isGlass(i - 1, k)) wall([i, k], [i, k + 1], centre(i - 1, k));
        if (i + 1 < rowsN && isGlass(i + 1, k)) wall([i + 1, k], [i + 1, k + 1], centre(i + 1, k));
        if (k > 0 && isGlass(i, k - 1)) wall([i, k], [i + 1, k], centre(i, k - 1));
        if (k + 1 < cols && isGlass(i, k + 1)) wall([i, k + 1], [i + 1, k + 1], centre(i, k + 1));
      }
  }
}

/** The inside of the pillars and the roof: their faces PILLAR in, facing into the cabin (the headlining). */
export function headliningInto(b: Builder) {
  patch(b, glassGrid(), 0, GLASS_Z.length - 1, 0, GLASS_POINTS - 1, -PILLAR, { inward: true, walls: false, skip: (i, k) => isGlass(i, k) });
}

/** Where the glass's foot is at z, its half-width and height: the door cards' tops come up to it. */
export function glassFoot(z: number): { x: number; y: number } {
  const [x, y] = glassSection(z)[0];
  return { x, y };
}

/**
 * The hatchback's bodywork, one geometry: the lower body (hollow over the cabin) with its pillars and roof.
 * (The traffic's cars are the same, scaled: npc/trafficSystem.ts.)
 */
export function bodyGeometry(): THREE.BufferGeometry {
  const b = new Builder();
  lowerBody(b);
  glasshouse(b, false);
  return b.geometry();
}

/** The hatchback's glass, one geometry: the windscreen, the doors' windows and the hatch's, set in the pillars. */
export function glassGeometry(): THREE.BufferGeometry {
  const b = new Builder();
  glasshouse(b, true);
  return b.geometry();
}
