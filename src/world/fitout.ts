import * as THREE from "three";
import type { Use } from "./usage";

/**
 * How a building with a use is fitted out: a reception inside its door, a corridor with rooms off it, and what's in
 * each (a surgery's couches, a school's tables, a shop's aisles). All of it is one mesh in vertex colours, so a big
 * building costs a draw or two. Shared by the web game and the native ports.
 */

type Pt = { x: number; z: number };
/** An inner wall, from a to b on the ground plan, the same on every storey. */
export type Wall = { x0: number; z0: number; x1: number; z1: number };
export const WALL_T = 0.12; // metres thick
const BODY = 0.36; // metres from a wall's middle a body stands, at the nearest
const MOST_PLANNED = 16000; // square metres: past this, one open floor
const HEAD = 2.05; // metres to a doorway's top
const CORRIDOR = 2.2;
const RECEPTION = 7;
const MOST_BOXES = 3200;

/** How wide a use's rooms are along the corridor; those not here are one open room. */
const ROOMS: Partial<Record<Use, number>> = { clinic: 3.8, office: 4.8, school: 7.5, hotel: 4 };

export type Shell = {
  /** The footprint's rectangle: inside its walls, along (a) and across (b), and a point of it on the map. */
  a0: number; a1: number; b0: number; b1: number;
  at: (a: number, b: number) => Pt;
  /** Whether (x, z) is in the building, `off` metres clear of its walls. */
  inside: (x: number, z: number, off: number) => boolean;
  /** Whether it's clear of the stairs, for something `half` metres about. */
  clear: (x: number, z: number, half: number) => boolean;
  doors: Pt[];
  /** Whether the footprint is more or less its rectangle: a corridor down it reaches everywhere. */
  square: boolean;
  /** The windows, on the map: a wall between two rooms doesn't end on one. */
  windows: { x: number; z: number; w: number }[];
};

export type Fitout = { walls: Wall[]; mesh?: THREE.BufferGeometry; people: Pt[] };

/** Boxes gathered into one mesh, each in its own colour. */
class Boxes {
  position: number[] = [];
  normal: number[] = [];
  colour: number[] = [];
  index: number[] = [];
  count = 0;
  private c = new THREE.Color();
  /** Centred at (x, y, z), `w` along the unit (ux, uz), `h` up, `d` across. */
  add(x: number, y: number, z: number, ux: number, uz: number, w: number, h: number, d: number, hex: number) {
    this.count++;
    this.c.setHex(hex);
    const axes = [[ux, 0, uz, w / 2], [0, 1, 0, h / 2], [-uz, 0, ux, d / 2]];
    for (let k = 0; k < 3; k++)
      for (const s of [1, -1]) {
        const n = axes[k], p = axes[(k + 1) % 3], q = axes[(k + 2) % 3];
        const base = this.position.length / 3;
        for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          this.position.push(
            x + s * n[0] * n[3] + i * p[0] * p[3] + j * q[0] * q[3],
            y + s * n[1] * n[3] + i * p[1] * p[3] + j * q[1] * q[3],
            z + s * n[2] * n[3] + i * p[2] * p[3] + j * q[2] * q[3],
          );
          this.normal.push(s * n[0], s * n[1], s * n[2]);
          this.colour.push(this.c.r, this.c.g, this.c.b);
        }
        const f = s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
        for (const i of f) this.index.push(base + i);
      }
  }
  geometry() {
    if (!this.count) return undefined;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.position), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(this.normal), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(this.colour), 3));
    g.setIndex(this.index);
    return g;
  }
}

const WOOD = 0xa9835a, DARK = 0x5a4632, WHITE = 0xe8e8e4, STEEL = 0x9aa0a6, BLACK = 0x23262a, BLUE = 0x4a6c94, GREEN = 0x5c8a5a, RED = 0x9c3f3a, CREAM = 0xd9cfb8, GREY = 0x6d7278;
const GOODS = [0x9e4a3c, 0xc2a057, 0x55785a, 0x47678c, 0xd6d1c2, 0x75567a, 0xb87a4c, 0x6a979b, 0x3a3f4a, 0xb9b2a2, 0x7f3238];
/** The same number every time for the j-th thing on shelf k: 0 to 1. */
const vary = (seed: number, k: number, j: number) => { const h = Math.sin(seed * 12.9 + k * 78.2 + j * 37.7) * 43758.5; return h - Math.floor(h); };
const goods = (seed: number, k: number, j: number) => GOODS[Math.floor(vary(seed, k + 9, j) * GOODS.length)];

/** A box of a thing: x, y (its foot), z, w, h, d, colour, in the thing's own place (z to its front). */
type Part = [number, number, number, number, number, number, number];
type Thing = { w: number; d: number; parts: Part[] };
const legs = (w: number, d: number, h: number, hex: number): Part[] =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [i * (w / 2 - 0.04), 0, j * (d / 2 - 0.04), 0.05, h, 0.05, hex]);
const chair = (hex: number): Thing => ({ w: 0.5, d: 0.5, parts: [...legs(0.44, 0.44, 0.44, STEEL), [0, 0.44, 0, 0.46, 0.06, 0.46, hex], [0, 0.5, -0.21, 0.46, 0.42, 0.05, hex]] });
const table = (w: number, d: number, hex = WOOD): Thing => ({ w, d, parts: [[0, 0.71, 0, w, 0.04, d, hex], ...legs(w, d, 0.71, STEEL)] });
const desk: Thing = {
  w: 1.5, d: 1.5,
  parts: [[0, 0.71, 0.35, 1.4, 0.04, 0.7, WOOD], ...legs(1.4, 0.7, 0.71, STEEL).map(([x, y, z, ...r]) => [x, y, z + 0.35, ...r] as Part), [0.45, 0, 0.35, 0.4, 0.6, 0.55, WHITE],
    [0, 0.75, 0.5, 0.2, 0.12, 0.14, BLACK], [0, 0.87, 0.52, 0.54, 0.33, 0.04, BLACK], [0, 0.75, 0.22, 0.42, 0.02, 0.14, BLACK],
    [0, 0, -0.35, 0.1, 0.44, 0.1, BLACK], [0, 0.44, -0.35, 0.48, 0.07, 0.48, BLUE], [0, 0.56, -0.58, 0.44, 0.5, 0.06, BLUE]],
};
const couch: Thing = { w: 0.75, d: 2, parts: [...legs(0.65, 1.8, 0.6, STEEL), [0, 0.6, 0, 0.68, 0.12, 1.9, BLUE], [0, 0.72, -0.7, 0.5, 0.08, 0.34, WHITE], [0, 0.72, 0.15, 0.56, 0.01, 1.3, 0xf2f4f5]] };
const sink: Thing = { w: 1.2, d: 0.55, parts: [[0, 0, 0, 1.2, 0.86, 0.5, WHITE], [0, 0.86, 0, 1.2, 0.04, 0.55, STEEL], [0, 0.9, -0.16, 0.04, 0.26, 0.04, STEEL], [0, 1.45, -0.12, 1.2, 0.6, 0.3, WHITE], [0, 0.9, -0.26, 1.2, 0.4, 0.02, 0xc9dbe0]] };
const cabinet = (hex: number): Thing => ({ w: 0.9, d: 0.45, parts: [[0, 0, 0, 0.9, 1.9, 0.42, hex], [0, 0.05, 0.215, 0.02, 1.8, 0.01, BLACK]] });
const books = (seed: number): Thing => ({
  w: 1.2, d: 0.36,
  parts: [[0, 0, -0.15, 1.2, 1.9, 0.03, DARK], [-0.59, 0, 0, 0.03, 1.9, 0.33, DARK], [0.59, 0, 0, 0.03, 1.9, 0.33, DARK],
    ...[0, 1, 2, 3, 4].flatMap((k): Part[] => [[0, 0.05 + k * 0.37, 0, 1.15, 0.03, 0.31, DARK], ...[0, 1, 2, 3, 4, 5].map((j): Part => [-0.475 + j * 0.19, 0.08 + k * 0.37, 0, 0.1 + vary(seed, k, j) * 0.085, 0.19 + vary(seed, k, j + 7) * 0.1, 0.18 + vary(seed, k, j + 3) * 0.05, goods(seed, k, j)])])],
});
const board = (hex: number): Thing => ({ w: 2.4, d: 0.12, parts: [[0, 0.95, -0.02, 2.4, 1.15, 0.04, STEEL], [0, 1, 0.01, 2.3, 1.05, 0.03, hex]] });
const notices: Thing = { w: 1.4, d: 0.1, parts: [[0, 1.05, -0.02, 1.4, 0.95, 0.04, DARK], [-0.4, 1.4, 0.01, 0.3, 0.42, 0.02, WHITE], [0.02, 1.3, 0.01, 0.32, 0.45, 0.02, 0xe6d27a], [0.44, 1.45, 0.01, 0.28, 0.38, 0.02, 0x9cc3de], [-0.38, 1.12, 0.01, 0.34, 0.22, 0.02, 0xe8b6a6]] };
const counter = (w: number, front: number): Thing => ({ w, d: 0.8, parts: [[0, 0, 0, w, 1.02, 0.6, front], [0, 1.02, 0, w + 0.06, 0.05, 0.72, WOOD], [w * 0.22, 1.07, -0.05, 0.5, 0.34, 0.05, BLACK], [-w * 0.25, 1.07, 0.05, 0.3, 0.02, 0.22, WHITE]] });
const plant: Thing = { w: 0.5, d: 0.5, parts: [[0, 0, 0, 0.36, 0.4, 0.36, CREAM], [0, 0.4, 0, 0.08, 0.5, 0.08, DARK], [0, 0.75, 0, 0.5, 0.5, 0.5, GREEN], [0, 1.15, 0, 0.34, 0.34, 0.34, 0x6f9c62]] };
const bed: Thing = { w: 1.5, d: 2.1, parts: [[0, 0, 0, 1.45, 0.35, 2, DARK], [0, 0.35, 0, 1.42, 0.2, 1.95, WHITE], [0, 0.5, 0.35, 1.48, 0.08, 1.2, BLUE], [-0.35, 0.55, -0.75, 0.55, 0.12, 0.35, WHITE], [0.35, 0.55, -0.75, 0.55, 0.12, 0.35, WHITE], [0, 0, -1.02, 1.5, 1.05, 0.06, DARK]] };
/** A shop's shelves, goods on both sides. */
const gondola = (w: number, seed: number): Thing => ({
  w, d: 0.9,
  parts: [[0, 0, 0, w, 0.14, 0.86, GREY], [0, 0.14, 0, w, 1.5, 0.05, WHITE],
    ...[0, 1, 2].flatMap((k): Part[] => [[0, 0.14 + k * 0.47, 0, w, 0.03, 0.8 - k * 0.12, WHITE], ...Array.from({ length: Math.round(w / (w > 2 ? 0.9 : 0.45)) }, (_, j): Part => [(j + 0.5) * (w / Math.round(w / (w > 2 ? 0.9 : 0.45))) - w / 2, 0.17 + k * 0.47, 0, w / Math.round(w / (w > 2 ? 0.9 : 0.45)) - 0.03, 0.18 + vary(seed, k, j) * 0.18, 0.72 - k * 0.12, goods(seed, k, j)])])],
});
const fridge: Thing = { w: 1.8, d: 0.75, parts: [[0, 0, 0, 1.8, 2, 0.7, WHITE], [0, 0.25, 0.33, 1.68, 1.55, 0.06, BLACK], ...[0, 1, 2, 3].map((k): Part => [0, 0.32 + k * 0.38, 0.35, 1.6, 0.22, 0.06, GOODS[(k * 3 + 3) % 11]])] };
const bench: Thing = { w: 2, d: 0.8, parts: [[0, 0.82, 0, 2, 0.08, 0.75, DARK], ...legs(1.9, 0.7, 0.82, STEEL), [0, 0.2, 0, 1.8, 0.04, 0.6, STEEL], [-0.7, 0.9, 0.1, 0.24, 0.24, 0.2, BLUE], [0.4, 0.9, -0.1, 0.6, 0.18, 0.3, RED], [0, 1.1, -0.36, 2, 0.9, 0.03, GREY]] };
const racking = (seed: number): Thing => ({
  w: 2.6, d: 1,
  parts: [[-1.27, 0, 0, 0.08, 2.5, 0.95, BLUE], [1.27, 0, 0, 0.08, 2.5, 0.95, BLUE], ...[0, 1, 2].flatMap((k): Part[] => [[0, 0.12 + k * 0.8, 0, 2.5, 0.07, 0.95, 0xd8742c], [-0.62, 0.19 + k * 0.8, 0, 1, 0.5, 0.75, (seed + k) % 2 ? 0xb08a5c : 0x8d9299], [0.62, 0.19 + k * 0.8, 0, 1, 0.42, 0.75, (seed + k) % 3 ? 0xb08a5c : 0x5f7f9a]])],
});
const crates: Thing = { w: 1.3, d: 1.1, parts: [[-0.3, 0, 0, 0.62, 0.6, 0.8, 0xa98256], [0.35, 0, 0.1, 0.56, 0.5, 0.6, 0x94714a], [-0.2, 0.6, 0, 0.5, 0.42, 0.5, 0xb58f62]] };
const sofa = (hex: number): Thing => ({ w: 2, d: 0.9, parts: [[0, 0.08, 0, 1.9, 0.34, 0.85, hex], [0, 0.42, -0.34, 1.9, 0.45, 0.2, hex], [-0.88, 0.42, 0, 0.18, 0.2, 0.85, hex], [0.88, 0.42, 0, 0.18, 0.2, 0.85, hex]] });
const pew: Thing = { w: 3, d: 0.8, parts: [[0, 0.42, 0, 3, 0.05, 0.4, DARK], [0, 0.42, -0.22, 3, 0.55, 0.05, DARK], [-1.48, 0, 0, 0.05, 0.95, 0.5, DARK], [1.48, 0, 0, 0.05, 0.95, 0.5, DARK]] };
const loo: Thing = { w: 0.6, d: 0.7, parts: [[0, 0, 0.05, 0.36, 0.4, 0.5, WHITE], [0, 0.4, -0.24, 0.42, 0.4, 0.18, WHITE], [0, 0.4, 0.06, 0.38, 0.03, 0.46, 0xdadada]] };
const basin: Thing = { w: 0.6, d: 0.5, parts: [[0, 0.7, 0, 0.5, 0.16, 0.4, WHITE], [0, 0, -0.08, 0.16, 0.7, 0.16, WHITE], [0, 1.2, -0.2, 0.5, 0.7, 0.02, 0xb9ccd2]] };

/** A place on the plan to set things out from: an origin, and which way its x and z run. */
type Frame = { x: number; z: number; ux: number; uz: number; vx: number; vz: number };

export function fitOut(use: Use, s: Shell, floors: number[], ceilings: number[], seed: number): Fitout {
  const boxes = new Boxes();
  const people: Pt[] = [];
  const doorway = (x: number, z: number, r: number) => s.doors.some((d) => Math.hypot(d.x - x, d.z - z) < r);
  let y = floors[0];
  const width = (s.a1 - s.a0) * (s.b1 - s.b0) < MOST_PLANNED ? ROOMS[use] : undefined;
  const huge = (s.a1 - s.a0) * (s.b1 - s.b0) > 4000;
  const DOORWAY = huge ? 1.9 : 1.2; // (a big building's are double doors)
  /** `thing` at (x, z) of the frame, its front to +z (`turn` 1: to +x, 2: to -z, 3: to -x); left out where it doesn't fit. */
  const set = (f: Frame, thing: Thing, x: number, z: number, turn = 0): Pt | undefined => {
    if (boxes.count > MOST_BOXES) return undefined;
    const c = [1, 0, -1, 0][turn & 3], n = [0, -1, 0, 1][turn & 3];
    const X = { x: f.ux * c + f.vx * n, z: f.uz * c + f.vz * n }, Z = { x: -f.ux * n + f.vx * c, z: -f.uz * n + f.vz * c };
    const px = f.x + f.ux * x + f.vx * z, pz = f.z + f.uz * x + f.vz * z;
    for (const [i, j] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const cx = px + (X.x * i * thing.w + Z.x * j * thing.d) / 2, cz = pz + (X.z * i * thing.w + Z.z * j * thing.d) / 2;
      if (!s.inside(cx, cz, 0.12) || !s.clear(cx, cz, 0.05) || doorway(cx, cz, 1.5)) return undefined;
    }
    for (const [bx, by, bz, w, h, d, hex] of thing.parts) boxes.add(px + X.x * bx + Z.x * bz, y + by + h / 2, pz + X.z * bx + Z.z * bz, X.x, X.z, w, h, d, hex);
    return { x: px, z: pz };
  };
  // the inner walls, on the plan
  const walls: Wall[] = [];
  /** Its pieces, `door` marked where one is (a head over it). */
  const pieces: (Wall & { door: boolean })[] = [];
  const run = (a0: number, b0: number, a1: number, b1: number, door?: number, at = s.at) => {
    const L = Math.hypot(a1 - a0, b1 - b0);
    if (L < 0.2) return;
    const steps = Math.ceil(L / 0.2);
    const spot = (t: number) => at(a0 + (a1 - a0) * t, b0 + (b1 - b0) * t);
    let from = -1, was = 0;
    const kindAt = (i: number) => {
      const p = spot((i + 0.5) / steps);
      if (!s.inside(p.x, p.z, 0.1) || !s.clear(p.x, p.z, 0.1) || doorway(p.x, p.z, 1.6)) return 0;
      return door !== undefined && Math.abs(((i + 0.5) / steps) * L - door) < DOORWAY / 2 ? 2 : 1;
    };
    for (let i = 0; i <= steps; i++) {
      const k = i < steps ? kindAt(i) : 0;
      if (k === was) continue;
      if (was) {
        const p = spot(from / steps), q = spot(i / steps);
        pieces.push({ x0: p.x, z0: p.z, x1: q.x, z1: q.z, door: was === 2 });
      }
      was = k;
      from = i;
    }
  };

  let parts: ((k: number) => void)[] = [];
  if (width) {
    // each wing of the building on its own corridor, a wall with a way through it between them
    const wings = s.square ? [s] : wingsIn(s);
    const door = s.doors[0];
    const off = (w: Shell) => { if (!door) return 0; const p = axes(w).local(door); return Math.hypot(Math.max(w.a0 - p.a, 0, p.a - w.a1), Math.max(w.b0 - p.b, 0, p.b - w.b1)); };
    const front = wings.reduce((best, w) => (off(w) < off(best) ? w : best), wings[0]);
    parts = wings.map((w) => wing(w, w === front));
    if (!s.square) for (const w of wings.slice(1)) border(w);
    if (!openUp()) (pieces.length = 0), (parts = []);
    for (const w of pieces) if (!w.door) walls.push({ x0: w.x0, z0: w.z0, x1: w.x1, z1: w.z1 });
  }
  if (!parts.length) parts = [wing(s, true, true)]; // (one open room: what it's for, or a shape no corridor suits)

  for (let k = 0; k < floors.length; k++) {
    y = floors[k];
    const tall = ceilings[k] - y;
    for (const w of pieces) {
      const L = Math.hypot(w.x1 - w.x0, w.z1 - w.z0);
      const foot = w.door ? HEAD : 0;
      if (tall - foot < 0.02) continue;
      const cx = (w.x0 + w.x1) / 2, cz = (w.z0 + w.z1) / 2, ux = (w.x1 - w.x0) / L, uz = (w.z1 - w.z0) / L;
      boxes.add(cx, y + (foot + tall) / 2, cz, ux, uz, L, tall - foot, WALL_T, use === "school" ? 0xdfe3d6 : 0xe4e0d6);
      if (w.door) for (const e of [-1, 1]) boxes.add(cx + (ux * e * L) / 2, y + HEAD / 2, cz + (uz * e * L) / 2, ux, uz, 0.06, HEAD, WALL_T + 0.05, WHITE);
      else boxes.add(cx, y + 0.06, cz, ux, uz, L, 0.12, WALL_T + 0.03, WHITE); // the skirting
    }
    for (const part of parts) part(k);
  }
  return { walls, mesh: boxes.geometry(), people: people.filter((p) => s.inside(p.x, p.z, 0.4) && s.clear(p.x, p.z, 0.4)) };

  /** The walls between wing `w` and the rest of the building, a way through at its corridor's end. */
  function border(w: Shell) {
    const { a0, a1, b0, b1 } = w, mid = (b0 + b1) / 2;
    for (const [p, q, na, nb] of [[[a0, b0], [a1, b0], 0, -1], [[a0, b1], [a1, b1], 0, 1], [[a0, b0], [a0, b1], -1, 0], [[a1, b0], [a1, b1], 1, 0]] as const) {
      const m = w.at((p[0] + q[0]) / 2 + na * 0.8, (p[1] + q[1]) / 2 + nb * 0.8);
      const at = [0.2, 0.8].map((t) => w.at(p[0] + (q[0] - p[0]) * t + na * 0.8, p[1] + (q[1] - p[1]) * t + nb * 0.8));
      if (![m, ...at].some((c) => s.inside(c.x, c.z, 0.1))) continue; // (the building's own wall)
      run(p[0], p[1], q[0], q[1], na ? mid - b0 : undefined, w.at);
    }
  }

  /** A doorway through any wall that shuts part of the building off (a wing of an L the corridor doesn't run into). */
  function openUp(): boolean {
    const len = s.a1 - s.a0, dep = s.b1 - s.b0;
    const { local } = axes(s);
    const STEP = huge ? 0.9 : 0.45;
    const cols = Math.ceil(len / STEP), rows = Math.ceil(dep / STEP);
    const cell = (a: number, b: number) => Math.floor((b - s.b0) / STEP) * cols + Math.floor((a - s.a0) / STEP);
    const mapAt = (i: number) => s.at(s.a0 + ((i % cols) + 0.5) * STEP, s.b0 + (Math.floor(i / cols) + 0.5) * STEP);
    const open = Array.from({ length: cols * rows }, (_, i) => { const p = mapAt(i); return s.inside(p.x, p.z, 0.3); });
    const seen = new Uint8Array(cols * rows);
    const shut = () => pieces.filter((w) => !w.door);
    let near = new Map<number, (Wall & { ex: number; ez: number })[]>();
    /** Room for a body to stand in cell i. */
    const roomIn = (i: number) => {
      if (!open[i]) return false;
      const p = mapAt(i);
      return !near.get(i)?.some((w) => {
        const t = Math.max(0, Math.min(1, ((p.x - w.x0) * w.ex + (p.z - w.z0) * w.ez) / (w.ex * w.ex + w.ez * w.ez)));
        return Math.hypot(p.x - w.x0 - w.ex * t, p.z - w.z0 - w.ez * t) < BODY;
      });
    };
    const lay = () => {
      near = new Map();
      for (const w of shut()) {
        const wall = { ...w, ex: w.x1 - w.x0, ez: w.z1 - w.z0 };
        const p = local({ x: w.x0, z: w.z0 }), q = local({ x: w.x1, z: w.z1 });
        for (let a = Math.min(p.a, q.a) - STEP; a <= Math.max(p.a, q.a) + STEP; a += STEP / 2)
          for (let b = Math.min(p.b, q.b) - STEP; b <= Math.max(p.b, q.b) + STEP; b += STEP / 2) {
            const i = cell(a, b), had = near.get(i);
            if (!had) near.set(i, [wall]);
            else if (had[had.length - 1] !== wall) had.push(wall); // (half steps: at whole ones, on the grid's own lines, rounding missed a cell)
          }
      }
    };
    const flood = (from: number) => {
      const queue = [from];
      seen[from] = 1;
      while (queue.length) {
        const i = queue.pop()!, c = i % cols, p = mapAt(i), solid = near.get(i);
        for (const j of [c > 0 ? i - 1 : -1, c < cols - 1 ? i + 1 : -1, i - cols, i + cols]) {
          if (j < 0 || j >= open.length || seen[j] || !roomIn(j)) continue;
          const q = mapAt(j);
          const side = (w: { x0: number; z0: number; ex: number; ez: number }, t: Pt) => (t.x - w.x0) * w.ez - (t.z - w.z0) * w.ex;
          const step = (t: { x: number; z: number }) => (q.x - p.x) * (t.z - p.z) - (q.z - p.z) * (t.x - p.x);
          if (solid?.some((w) => side(w, p) * side(w, q) <= 0 && step({ x: w.x0, z: w.z0 }) * step({ x: w.x1, z: w.z1 }) <= 0)) continue;
          seen[j] = 1;
          queue.push(j);
        }
      }
    };
    // (from inside the door: the nearest open cell to it)
    let start = -1, least = Infinity;
    lay();
    open.forEach((is, i) => {
      if (!is || !roomIn(i)) return;
      const p = mapAt(i), d = s.doors.length ? Math.hypot(p.x - s.doors[0].x, p.z - s.doors[0].z) : i;
      if (d < least) (least = d), (start = i);
    });
    if (start < 0) return true;
    flood(start);
    for (let n = 0; n < 200; n++) {
      const found = shut().map((w) => {
        const L = Math.hypot(w.x1 - w.x0, w.z1 - w.z0);
        if (L < DOORWAY + 0.2) return undefined;
        const ux = (w.x1 - w.x0) / L, uz = (w.z1 - w.z0) / L;
        for (const t of [0.5, 0.25, 0.75, 0.1, 0.9, 0.38, 0.62]) {
          const mid = Math.max(DOORWAY / 2 + 0.05, Math.min(L - DOORWAY / 2 - 0.05, L * t));
          const x = w.x0 + ux * mid, z = w.z0 + uz * mid;
          const sides = [1, -1].map((e) => { const q = local({ x: x - uz * e * (BODY + 0.1 + STEP * 0.7), z: z + ux * e * (BODY + 0.1 + STEP * 0.7) }); return q.a > s.a0 && q.a < s.a1 && q.b > s.b0 && q.b < s.b1 ? cell(q.a, q.b) : -1; });
          if (sides.some((i) => i < 0 || !roomIn(i)) || seen[sides[0]] === seen[sides[1]]) continue;
          return { w, ux, uz, mid, from: seen[sides[0]] ? sides[0] : sides[1] };
        }
        return undefined;
      }).find((f) => f);
      if (!found) break;
      // (through every wall that stands there: two wings side by side each have their own, a hand's width apart)
      const { ux, uz } = found, cx = found.w.x0 + ux * found.mid, cz = found.w.z0 + uz * found.mid;
      for (const w of shut()) {
        const L = Math.hypot(w.x1 - w.x0, w.z1 - w.z0), vx = (w.x1 - w.x0) / L, vz = (w.z1 - w.z0) / L;
        const m = (cx - w.x0) * vx + (cz - w.z0) * vz;
        if (Math.abs(vx * ux + vz * uz) < 0.99 || Math.abs((cx - w.x0) * vz - (cz - w.z0) * vx) > 1 || m < -DOORWAY / 2 || m > L + DOORWAY / 2) continue;
        const cut = (t0: number, t1: number, isDoor: boolean) => ({ x0: w.x0 + vx * t0, z0: w.z0 + vz * t0, x1: w.x0 + vx * t1, z1: w.z0 + vz * t1, door: isDoor, long: t1 - t0 });
        const t0 = Math.max(0, m - DOORWAY / 2), t1 = Math.min(L, m + DOORWAY / 2);
        pieces.splice(pieces.indexOf(w), 1, ...[cut(0, t0, false), cut(t0, t1, true), cut(t1, L, false)].filter((q) => q.long > 0.05));
      }
      lay();
      flood(found.from); // (from this side: it's a way through only if you can walk it)
    }
    // still shut off: the walls about it go, rather than all of them
    for (let n = 0; n < 6; n++) {
      const about = shut().filter((w) => {
        const L = Math.hypot(w.x1 - w.x0, w.z1 - w.z0), nx = -(w.z1 - w.z0) / L, nz = (w.x1 - w.x0) / L;
        return [0.15, 0.5, 0.85].some((t) => [1, -1].some((e) => {
          const q = local({ x: w.x0 + (w.x1 - w.x0) * t + nx * e * (BODY + STEP), z: w.z0 + (w.z1 - w.z0) * t + nz * e * (BODY + STEP) });
          if (q.a <= s.a0 || q.a >= s.a1 || q.b <= s.b0 || q.b >= s.b1) return false;
          const c = cell(q.a, q.b);
          return !seen[c] && roomIn(c);
        }));
      });
      if (!about.length) break;
      for (const w of about) pieces.splice(pieces.indexOf(w), 1);
      lay();
      seen.fill(0);
      flood(start);
    }
    let all = 0, got = 0;
    for (let i = 0; i < open.length; i++) if (roomIn(i)) all++, (got += seen[i]);
    return got > all * 0.9;
  }

  /** One wing of the building (or all of it): its walls planned, and what furnishes storey k. */
  function wing(s: Shell, front: boolean, whole = false): (k: number) => void {
  const len = s.a1 - s.a0, dep = s.b1 - s.b0;
  const { A, B, local } = axes(s);
  const frameAt = (a: number, b: number, side = 1): Frame => {
    const p = s.at(a, b);
    return { x: p.x, z: p.z, ux: A.x, uz: A.z, vx: B.x * side, vz: B.z * side };
  };
  type Room = { a0: number; a1: number; side: 1 | -1; depth: number; doorAt: number };
  const rooms: Room[] = [];
  const mid = (s.b0 + s.b1) / 2;
  const door = s.doors.length && (front || whole) ? local(s.doors[0]) : { a: s.a0, b: mid };
  const corridor = !whole && len > 10 && dep > 8.4;
  let hall: { a0: number; a1: number; side: 1 | -1 | 0 } | undefined; // the reception: which stretch, which side (0: all across)
  if (corridor && width) {
    const out = { a: Math.min(door.a - s.a0, s.a1 - door.a), b: Math.min(door.b - s.b0, s.b1 - door.b) };
    if (!front) hall = undefined;
    else if (out.b <= out.a) {
      const a0 = Math.max(s.a0, Math.min(door.a - RECEPTION / 2, s.a1 - RECEPTION));
      hall = { a0, a1: Math.min(s.a1, a0 + RECEPTION), side: door.b > mid ? 1 : -1 };
    } else hall = door.a - s.a0 < s.a1 - door.a ? { a0: s.a0, a1: s.a0 + Math.min(6, len / 3), side: 0 } : { a0: s.a1 - Math.min(6, len / 3), a1: s.a1, side: 0 };
    const panes = s.windows.map((w) => ({ ...local(w), w: w.w }));
    for (const side of [1, -1] as const) {
      const outer = side > 0 ? s.b1 : s.b0;
      const inner = mid + (side * CORRIDOR) / 2;
      const spans = hall && (hall.side === 0 || hall.side === side) ? [[s.a0, hall.a0], [hall.a1, s.a1]] : [[s.a0, s.a1]];
      for (const [p, q] of spans) {
        if (q - p < 2.4) continue;
        const count = Math.max(1, Math.round((q - p) / width));
        const cuts = [p];
        for (let i = 1; i < count; i++) {
          let a = p + ((q - p) * i) / count;
          const on = panes.find((w) => Math.abs(w.b - outer) < 1.2 && Math.abs(w.a - a) < w.w / 2 + 0.15);
          if (on) a = on.a + (a >= on.a ? 1 : -1) * (on.w / 2 + 0.2);
          if (a - cuts[cuts.length - 1] > 1.8 && q - a > 1.8) cuts.push(a);
        }
        cuts.push(q);
        for (let i = 0; i + 1 < cuts.length; i++) {
          const doorAt = cuts[i] + Math.min(1, (cuts[i + 1] - cuts[i]) / 2);
          rooms.push({ a0: cuts[i], a1: cuts[i + 1], side, depth: Math.abs(outer - inner), doorAt });
          run(cuts[i], inner, cuts[i + 1], inner, doorAt - cuts[i], s.at);
          if (i > 0) run(cuts[i], outer + side * 0.6, cuts[i], inner, undefined, s.at);
        }
        for (const end of [p, q]) if (end > s.a0 + 0.01 && end < s.a1 - 0.01) run(end, outer + side * 0.6, end, inner, undefined, s.at);
      }
    }
  }

  return (k) => {
    if (corridor) {
      if (hall) reception(k);
      rooms.forEach((r, i) => furnishRoomOff(r, i + k * 7));
    } else open(k);
  };

  /** Inside the door: the desk facing it, seats, notices. */
  function reception(k: number) {
    const h = hall!;
    const seat = use === "clinic" ? BLUE : use === "school" ? RED : GREY;
    if (h.side !== 0) {
      // (from the outer wall towards the corridor: x along the building, z in from the door)
      const outer = h.side > 0 ? s.b1 : s.b0;
      const f = frameAt((h.a0 + h.a1) / 2, outer, -h.side as 1 | -1);
      const W = h.a1 - h.a0, D = Math.abs(outer - mid) - CORRIDOR / 2;
      const dx = door.a - (h.a0 + h.a1) / 2;
      const at = dx > 0 ? -W / 2 + 1.7 : W / 2 - 1.7; // the desk to the side of the door with more room
      const turn = 2;
      if (k === 0) {
        if (set(f, counter(2.4, use === "clinic" ? 0x6d93b0 : 0x8c7355), at, Math.max(2.2, D - 1.3), turn)) people.push(on(f, at, Math.max(2.2, D - 1.3) + 0.75));
        set(f, notices, at, D + CORRIDOR - 0.12, 2);
      }
      const row = at > 0 ? -W / 2 + 0.45 : W / 2 - 0.45;
      for (let z = 0.6; z < D - 0.3; z += 0.6) set(f, chair(seat), row, z, at > 0 ? 1 : 3);
      if (D > 4.5) for (let z = 2; z < D - 1; z += 0.6) set(f, chair(seat), row - Math.sign(row) * 1.6, z, at > 0 ? 3 : 1);
      set(f, plant, at, 0.5);
      if (k === 0 && D > 4) people.push(on(f, row - Math.sign(row) * 0.8, D * 0.55));
    } else {
      const left = h.a0 <= s.a0 + 0.01;
      const f = frameAt(left ? h.a0 : h.a1, mid);
      const dir = left ? 1 : -1;
      const D = h.a1 - h.a0;
      if (k === 0) {
        const z = s.b1 - mid - 1.6;
        if (set(f, counter(2.4, use === "clinic" ? 0x6d93b0 : 0x8c7355), dir * (D - 1.6), z, left ? 3 : 1)) people.push(on(f, dir * (D - 0.8), z));
      }
      for (let x = 0.6; x < D - 0.6; x += 0.6) set(f, chair(seat), dir * x, s.b0 - mid + 0.45, 0);
      set(f, plant, dir * (D - 0.5), s.b0 - mid + 0.5);
    }
  }
  function on(f: Frame, x: number, z: number): Pt {
    return { x: f.x + f.ux * x + f.vx * z, z: f.z + f.uz * x + f.vz * z };
  }

  /** One of the rooms off the corridor: x along it from its middle, z in from its window to its door. */
  function furnishRoomOff(r: Room, i: number) {
    const outer = r.side > 0 ? s.b1 : s.b0;
    const f = frameAt((r.a0 + r.a1) / 2, outer, -r.side as 1 | -1);
    const W = r.a1 - r.a0, D = r.depth;
    const free = r.doorAt < (r.a0 + r.a1) / 2 ? 1 : -1; // the side its door isn't
    const wall = free * (W / 2);
    const pick = (i + seed) % 6;
    if (use === "clinic") {
      if (pick === 5) {
        set(f, loo, wall - free * 0.5, 0.55);
        set(f, basin, wall - free * 1.4, 0.4);
        set(f, cabinet(WHITE), -wall + free * 0.6, 0.35);
      } else {
        set(f, couch, wall - free * 0.5, 1.3);
        set(f, desk, -wall + free * 0.95, 1, 2);
        set(f, chair(BLUE), -wall + free * 0.5, 2.3, 2);
        set(f, sink, wall - free * 0.75, D - 0.4, 2);
        set(f, notices, wall - free * 0.1, 3.2, free > 0 ? 3 : 1);
      }
    } else if (use === "office") {
      if (pick === 4) {
        set(f, table(Math.min(2.4, W - 2.2), 1.1), 0, D / 2);
        for (const x of [-0.7, 0, 0.7]) set(f, chair(GREY), x, D / 2 - 0.85), set(f, chair(GREY), x, D / 2 + 0.85, 2);
        set(f, board(WHITE), 0, 0.12);
      } else {
        for (let z = 1; z < D - 1.2; z += 1.9) set(f, desk, wall - free * 0.95, z, free > 0 ? 1 : 3), z + 1.9 < D - 1 && set(f, desk, -wall + free * 0.95, z, free > 0 ? 3 : 1);
        set(f, cabinet(GREY), wall - free * 0.6, D - 0.35, 2);
      }
    } else if (use === "school") {
      set(f, board(i % 2 ? WHITE : 0x2c4a3a), wall - free * 0.1, D / 2, free > 0 ? 3 : 1);
      set(f, desk, wall - free * 1.3, 1.2, free > 0 ? 3 : 1);
      for (let x = 2.8; x < W - 0.8; x += 1.5)
        for (let z = 0.9; z < D - 1.3; z += 1.6) {
          set(f, table(0.6, 1.3, 0xc9a877), wall - free * x, z);
          for (const e of [-0.35, 0.35]) set(f, chair([BLUE, RED, GREEN][i % 3]), wall - free * (x + 0.5), z + e, free > 0 ? 1 : 3);
        }
    } else {
      set(f, bed, wall - free * 1.15, 1.7, free > 0 ? 3 : 1);
      set(f, desk, -wall + free * 0.95, 1, 2);
      set(f, cabinet(WOOD), wall - free * 0.6, D - 0.35, 2);
    }
  }

  /** One open room: a shop's aisles, a café's tables, a hall's stage. */
  function open(k: number) {
    const f = frameAt((s.a0 + s.a1) / 2, mid);
    const L = len / 2, H = dep / 2;
    const head = door.a > (s.a0 + s.a1) / 2 ? -1 : 1; // the end the door isn't at
    const big = len * dep > 500;
    const staff = (thing: Thing, x: number, z: number, turn: number, back: number) => {
      const p = set(f, thing, x, z, turn);
      if (p && k === 0 && people.length < 3) people.push(on(f, x + [0, -1, 0, 1][turn] * back, z + [-1, 0, 1, 0][turn] * back));
      return p;
    };
    if (use === "shop") {
      const tills = big ? Math.min(6, Math.floor(dep / 4)) : 1;
      for (let i = 0; i < tills; i++) staff(counter(1.9, BLUE), -head * (L - 2.6), (i - (tills - 1) / 2) * 3, head > 0 ? 3 : 1, 0.8);
      const w = big ? 3.6 : 1.8, gap = big ? 3.1 : 2.3;
      const rows = Math.max(1, Math.floor((dep - 2.6) / gap));
      for (let j = 0; j < rows; j++)
        for (let x = -L + 4.8, i = 0; x + w / 2 < L - 1.7; x += w + 0.02, i++) if (i % 5 !== 4) set(f, gondola(w, i + j * 3 + seed), head * x, (j - (rows - 1) / 2) * gap);
      for (let z = -H + 1; z < H - 0.8; z += 1.85) set(f, fridge, head * (L - 0.45), z, head > 0 ? 3 : 1);
    } else if (use === "cafe") {
      staff(counter(Math.min(3.6, dep * 0.5), 0x4f6b5a), head * (L - 1.8), 0, head > 0 ? 3 : 1, 0.8);
      set(f, books(seed), head * (L - 0.3), 0, head > 0 ? 3 : 1);
      for (let x = -L + 1.3; x < L - 3; x += 2.3)
        for (let z = -H + 1.1; z < H - 0.8; z += 2.1) {
          if (!set(f, table(0.8, 0.8), head * x, z)) continue;
          set(f, chair(DARK), head * x, z - 0.65), set(f, chair(DARK), head * x, z + 0.65, 2);
        }
    } else if (use === "library") {
      staff(counter(2.2, WOOD), -head * (L - 3), H - 2, 2, 0.8);
      for (let x = -L + 0.9, i = 0; x < L - 0.7; x += 1.25, i++) set(f, books(i + seed), x, -H + 0.3), set(f, books(i + 5), x, H - 0.3, 2);
      for (let x = -L + 5; x < L - 1.5; x += 2.6)
        for (let z = -H + 2.2; z < H - 2; z += 1.25) if (Math.abs(z) > 1.4) set(f, books(Math.round(x + z * 3) & 7), head * x, z, head > 0 ? 3 : 1), set(f, books(Math.round(x * 3 + z) & 7), head * (x + 0.37), z, head > 0 ? 1 : 3);
      set(f, table(1.8, 1), 0, 0), set(f, chair(WOOD), -0.4, -0.8), set(f, chair(WOOD), 0.4, 0.8, 2);
    } else if (use === "hall") {
      const w = Math.min(dep - 1.4, 7);
      set(f, { w, d: 2.4, parts: [[0, 0, 0, w, 0.6, 2.4, DARK], [0, 0.6, -1.12, w, 2, 0.06, RED]] }, head * (L - 1.5), 0, head > 0 ? 3 : 1);
      for (let x = -L + 3.4; x < L - 4.4; x += 1.1) for (let z = -Math.min(H - 1, 5); z <= Math.min(H - 1, 5); z += 0.6) if (Math.abs(z) > 0.7) set(f, chair(BLUE), head * x, z, head > 0 ? 1 : 3);
      staff(table(1.8, 0.7), -head * (L - 1.4), -H + 1, 0, 0.7);
      set(f, notices, -head * (L - 2.8), H - 0.1, 2);
    } else if (use === "workshop") {
      for (let x = -L + 1.6; x < L - 1.4; x += 2.7) set(f, racking(Math.round(x) & 7), x, H - 0.65, 2);
      for (let x = -L + 1.6; x < L - 1.4; x += 3.2) staff(bench, x, -H + 0.6, 0, -1);
      if (dep > 9) for (let x = -L + 3; x < L - 3; x += big ? 5.2 : 3.6) for (let z = -H + 4.5; z < H - 3.4; z += big ? 4.4 : 3) set(f, crates, x, z);
    } else if (use === "chapel" || use === "station") {
      const rowsTo = use === "chapel" ? 3.4 : 1.5;
      for (let x = -L + 2.4; x < L - rowsTo; x += use === "chapel" ? 1.05 : 2.6)
        for (const e of [-1, 1]) for (let n = 0, z = 0.8 + 1.5; z + 1.5 < H - 0.2 && n < 3; z += 3.7, n++) set(f, pew, head * x, e * z, head > 0 ? 1 : 3);
      if (use === "chapel") {
        set(f, { w: 2.2, d: 1, parts: [[0, 0, 0, 2.1, 0.95, 0.85, DARK], [0, 0.95, 0, 2.2, 0.05, 1, WHITE], [0, 1, -0.2, 0.06, 0.6, 0.06, 0xc9a24a], [0, 1.32, -0.2, 0.34, 0.06, 0.06, 0xc9a24a]] }, head * (L - 1), 0, head > 0 ? 3 : 1);
        staff({ w: 0.7, d: 0.6, parts: [[0, 0, 0, 0.5, 1.15, 0.4, DARK], [0, 1.15, 0, 0.62, 0.05, 0.52, WOOD]] }, head * (L - 2.6), -Math.min(H - 1, 2.2), head > 0 ? 3 : 1, 0.7);
      } else staff(counter(2, BLUE), head * (L - 1.5), 0, head > 0 ? 3 : 1, 0.8);
    } else if (use === "mosque") {
      // the carpet in rows, the niche and the steps at the far end, shoes by the door
      for (let x = -L + 2.6; x < L - 1.6; x += 1.25) set(f, { w: 1.18, d: dep - 1.4, parts: [[0, 0.005, 0, 1.18, 0.012, dep - 1.4, 0x7a2430], [0.56, 0.018, 0, 0.05, 0.004, dep - 1.4, 0xc9a24a]] }, head * x, 0, head > 0 ? 0 : 2);
      set(f, { w: 1.8, d: 0.4, parts: [[-0.75, 0, 0, 0.3, 2.2, 0.3, WHITE], [0.75, 0, 0, 0.3, 2.2, 0.3, WHITE], [0, 2.05, 0, 1.8, 0.2, 0.3, 0xc9a24a], [0, 0, -0.1, 1.2, 2.05, 0.06, 0x2f6a5a]] }, head * (L - 0.4), 0, head > 0 ? 3 : 1);
      set(f, { w: 0.9, d: 1.4, parts: [[0, 0, 0.45, 0.9, 0.25, 0.5, DARK], [0, 0, 0, 0.9, 0.5, 0.5, DARK], [0, 0, -0.45, 0.9, 0.75, 0.5, DARK]] }, head * (L - 1), 1.8, head > 0 ? 3 : 1);
      set(f, books(seed), -head * (L - 0.8), H - 0.3, 2);
      if (k === 0) people.push(on(f, head * (L - 1.6), -1.4));
    } else if (use === "store") {
      for (let x = -L + 0.9; x < L - 0.7; x += 1.9) set(f, crates, x, H - 0.7), len * dep > 40 && set(f, crates, x + 0.4, -H + 0.7);
    } else if (use === "office") {
      for (let x = -L + 1; x < L - 0.8; x += 2) for (let z = -H + 1; z < H - 0.7; z += 2.1) staff(desk, x, z, 0, 1.1);
    } else if (use === "clinic") {
      staff(counter(1.8, 0x6d93b0), head * (L - 1.6), 0, head > 0 ? 3 : 1, 0.8);
      for (let x = -L + 1; x < L - 3; x += 0.6) set(f, chair(BLUE), head * x, H - 0.4, 2);
      set(f, couch, head * (L - 1.2), -H + 1.2);
      set(f, sink, head * (L - 2.6), -H + 0.4);
    } else if (use === "school") {
      set(f, board(WHITE), head * (L - 0.15), 0, head > 0 ? 3 : 1);
      staff(desk, head * (L - 1.6), H - 1.2, head > 0 ? 3 : 1, 1);
      for (let x = -L + 1.4; x < L - 2.6; x += 1.5) for (let z = -H + 1; z < H - 0.8; z += 1.6) set(f, table(0.6, 1.3, 0xc9a877), head * x, z), set(f, chair(BLUE), head * (x - 0.5), z - 0.3, head > 0 ? 1 : 3), set(f, chair(BLUE), head * (x - 0.5), z + 0.3, head > 0 ? 1 : 3);
    } else if (use === "hotel") {
      if (k === 0) staff(counter(2, DARK), head * (L - 1.7), 0, head > 0 ? 3 : 1, 0.8), set(f, sofa(RED), 0, H - 0.6, 2), set(f, sofa(RED), 0, -H + 0.6), set(f, table(1, 0.6), 0, 0);
      else set(f, bed, 0, H - 1.3, 2), set(f, bed, 0, -H + 1.3);
    }
  }
  }
}

/** Which way a shell's a and b run on the map, and a point of the map in them. */
function axes(s: Shell) {
  const o = s.at(0, 0), pa = s.at(1, 0), pb = s.at(0, 1);
  const A = { x: pa.x - o.x, z: pa.z - o.z }, B = { x: pb.x - o.x, z: pb.z - o.z };
  return { A, B, local: (p: Pt) => ({ a: (p.x - o.x) * A.x + (p.z - o.z) * A.z, b: (p.x - o.x) * B.x + (p.z - o.z) * B.z }) };
}

const MOST_WINGS = 5;
/** An irregular building as rectangles: the biggest that fits in it, then the biggest in what's left; each its long way along a. */
function wingsIn(s: Shell): Shell[] {
  const len = s.a1 - s.a0, dep = s.b1 - s.b0;
  const step = Math.max(0.6, Math.sqrt((len * dep) / 4000));
  const cols = Math.floor(len / step), rows = Math.floor(dep / step);
  const free = new Uint8Array(cols * rows);
  const isIn = (a: number, b: number) => { const p = s.at(a, b); return s.inside(p.x, p.z, 0.05); };
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) free[j * cols + i] = isIn(s.a0 + (i + 0.5) * step, s.b0 + (j + 0.5) * step) ? 1 : 0;
  const out: Shell[] = [], taken: { a0: number; a1: number; b0: number; b1: number }[] = [];
  while (out.length < MOST_WINGS) {
    // the biggest rectangle of free cells: each row's columns' heights so far, spread both ways
    const high = new Uint16Array(cols);
    let best = { n: 0, i0: 0, i1: 0, j0: 0, j1: 0 };
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) high[i] = free[j * cols + i] ? high[i] + 1 : 0;
      const stack: number[] = [];
      for (let i = 0; i <= cols; i++) {
        const h = i < cols ? high[i] : 0;
        while (stack.length && high[stack[stack.length - 1]] >= h) {
          const t = high[stack.pop()!], from = stack.length ? stack[stack.length - 1] + 1 : 0;
          if (t * (i - from) > best.n) best = { n: t * (i - from), i0: from, i1: i, j0: j - t + 1, j1: j + 1 };
        }
        stack.push(i);
      }
    }
    if (Math.min(best.i1 - best.i0, best.j1 - best.j0) * step < 3 || (out.length && best.n * step * step < 25)) break;
    for (let j = best.j0; j < best.j1; j++) free.fill(0, j * cols + best.i0, j * cols + best.i1);
    let a0 = s.a0 + best.i0 * step, a1 = s.a0 + best.i1 * step, b0 = s.b0 + best.j0 * step, b1 = s.b0 + best.j1 * step;
    // (out from the cells to its walls, or to the wing beside it: no sliver left between them)
    const fits = (a: number, b: number) => isIn(a, b) && !taken.some((t) => a > t.a0 && a < t.a1 && b > t.b0 && b < t.b1);
    const edge = (at: (t: number) => [number, number]) => { for (let t = 0.02; t < 1; t += 0.06) if (!fits(...at(t))) return false; return true; };
    for (let d = 0; d < step * 1.5 && edge((t) => [a0 - 0.1, b0 + (b1 - b0) * t]); d += 0.1) a0 -= 0.1;
    for (let d = 0; d < step * 1.5 && edge((t) => [a1 + 0.1, b0 + (b1 - b0) * t]); d += 0.1) a1 += 0.1;
    for (let d = 0; d < step * 1.5 && edge((t) => [a0 + (a1 - a0) * t, b0 - 0.1]); d += 0.1) b0 -= 0.1;
    for (let d = 0; d < step * 1.5 && edge((t) => [a0 + (a1 - a0) * t, b1 + 0.1]); d += 0.1) b1 += 0.1;
    taken.push({ a0, a1, b0, b1 });
    out.push(a1 - a0 >= b1 - b0 ? { ...s, a0, a1, b0, b1 } : { ...s, a0: b0, a1: b1, b0: a0, b1: a1, at: (a, b) => s.at(b, a) });
  }
  return out.length ? out : [s];
}

/** (x, z) held `radius` off the inner walls: a body or a camera that's walked up to one. */
export function holdOffWalls(x: number, z: number, radius: number, walls: Wall[] | undefined): Pt {
  const p = { x, z };
  if (!walls?.length) return p;
  const r = radius + WALL_T / 2;
  for (let pass = 0; pass < 2; pass++)
    for (const w of walls) {
      const ex = w.x1 - w.x0, ez = w.z1 - w.z0;
      const t = Math.max(0, Math.min(1, ((p.x - w.x0) * ex + (p.z - w.z0) * ez) / (ex * ex + ez * ez)));
      const dx = p.x - w.x0 - ex * t, dz = p.z - w.z0 - ez * t;
      const d = Math.hypot(dx, dz);
      if (d >= r || d < 1e-6) continue;
      p.x += (dx / d) * (r - d);
      p.z += (dz / d) * (r - d);
    }
  return p;
}

/** How far of the way from `from` to `to` you see before an inner wall (1: all of it). */
export function clearToWalls(from: Pt, to: Pt, walls: Wall[] | undefined): number {
  let best = 1;
  const dx = to.x - from.x, dz = to.z - from.z;
  const L = Math.hypot(dx, dz);
  if (L < 1e-6) return 1;
  for (const w of walls ?? []) {
    const ex = w.x1 - w.x0, ez = w.z1 - w.z0;
    const det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-9) continue;
    const qx = w.x0 - from.x, qz = w.z0 - from.z;
    const t = (qx * ez - qz * ex) / det, u = (qx * dz - qz * dx) / det;
    if (t >= 0 && u >= -0.02 && u <= 1.02) best = Math.min(best, Math.max(0, t - 0.2 / L));
  }
  return best;
}
