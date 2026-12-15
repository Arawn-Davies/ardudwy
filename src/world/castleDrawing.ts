/**
 * How Harlech castle is drawn, over the survey's blocks (castlePlan.ts): its towers as true drums, round, with
 * a battered foot, a string course and battlements, each stair turret over one a small drum of its own; and
 * battlements along the outer edges of its high walls. Only the drawing: what's solid stays the survey's cells
 * (the plan's walks, arches and stairs laid into them). Shared by the web game and the ports' bake.
 */
import type { CastleGrid } from "./castlePlan";

/** A tower drawn as a drum: its centre and radius (the game's x east, z south, metres). */
export type Tower = { name: string; source: string; x: number; z: number; radius: number };
/** What the drawing adds to the survey's blocks: the cells it draws instead (1: not drawn as a block), and its
 * own faces, local to the grid's north-west corner like the blocks' (triangles, unindexed). */
export type Dressing = { hidden: Uint8Array; positions: Float32Array; normals: Float32Array };

const CLARK = "G.T. Clark, Mediaeval Military Architecture in England vol. 2 (1884): corner towers drums 34 ft (10.4 m) across";

/** Harlech's towers: the corner drums at Clark's 10.4 m across, each centred where its wall best covers the
 * survey's round corner (their 1343 names: docs/castle-reference.md); the gatehouse's front towers and its rear
 * ones (the stair turrets on Pennant's plan) at the survey's own size. */
export const HARLECH_TOWERS: Tower[] = [
  { name: "the Chapel tower (north-west)", source: `${CLARK}; centred on the survey's round corner`, x: -24.6, z: -21.1, radius: 5.2 },
  { name: "the Prison tower (north-east)", source: `${CLARK}; centred on the survey's round corner`, x: 19.5, z: -24.9, radius: 5.2 },
  { name: "the Weathercock tower (south-west)", source: `${CLARK}; centred on the survey's round corner`, x: -24.8, z: 30, radius: 5.2 },
  { name: "the Garden tower (south-east)", source: `${CLARK}; centred on the survey's round corner`, x: 19.3, z: 33.4, radius: 5.2 },
  { name: "the gatehouse's north front tower", source: "the survey: its rounded front and hollow inside, north of the gate passage", x: 23.6, z: -2, radius: 4 },
  { name: "the gatehouse's south front tower", source: "the survey: its rounded front and hollow inside, south of the gate passage", x: 23.6, z: 10.6, radius: 4 },
  { name: "the gatehouse's north rear tower", source: "Pennant's plan (1781): the gatehouse's rear stair turrets; placed on the survey", x: 8.6, z: -7.7, radius: 3.5 },
  { name: "the gatehouse's south rear tower", source: "Pennant's plan (1781): the gatehouse's rear stair turrets; placed on the survey", x: 8.6, z: 14, radius: 3.5 },
];

/** A merlon's height over the wall-top it stands on, its length along it and the gap (crenel) between two. */
export const MERLON_HEIGHT = 0.8;
const MERLON_LENGTH = 1;
const CRENEL = 0.5;
/** Masonry this high above the ground or more is a curtain or a tower (battlemented); lower is a stair, a pier. */
const BATTLEMENTED_ABOVE = 6;
/** How much higher than a drum a turret stands, or lower its hollow inside, to be told from the drum. */
const TURRET_OVER = 2;
/** A drum's foot: battered out this far at the ground, up to this height; its string course a band this proud. */
const BATTER = 0.3;
const BATTER_UP = 1.8;
const STRING_PROUD = 0.15;
const STRING_DEPTH = 0.25;
const SEGMENTS = 48;

type V = [number, number, number];

export function dressCastle(g: CastleGrid, towers: Tower[], ground: (x: number, z: number) => number, footing = 0.5): Dressing {
  const hidden = new Uint8Array(g.cols * g.rows);
  const positions: number[] = [];
  const normals: number[] = [];
  const local = (x: number, y: number, z: number): V => [x - g.x, y, z - g.z];
  const tri = (a: V, b: V, c: V, n: V) => {
    positions.push(...a, ...b, ...c);
    for (let k = 0; k < 3; k++) normals.push(...n);
  };
  const quad = (a: V, b: V, c: V, d: V, n: V) => {
    tri(a, b, c, n);
    tri(a, c, d, n);
  };
  const centreOf = (i: number, j: number) => ({ x: g.x + (i + 0.5) * g.cell, z: g.z + (j + 0.5) * g.cell });

  /** A ring's wall: from `lo(x, z)` to `hi` at radius r, facing out (or in). */
  const ringWall = (cx: number, cz: number, r: number, lo: (x: number, z: number) => number, hi: (x: number, z: number) => number, out: boolean, segments = SEGMENTS) => {
    for (let s = 0; s < segments; s++) {
      const a0 = (s / segments) * Math.PI * 2, a1 = ((s + 1) / segments) * Math.PI * 2, am = (a0 + a1) / 2;
      const x0 = cx + r * Math.cos(a0), z0 = cz + r * Math.sin(a0), x1 = cx + r * Math.cos(a1), z1 = cz + r * Math.sin(a1);
      const n: V = out ? [Math.cos(am), 0, Math.sin(am)] : [-Math.cos(am), 0, -Math.sin(am)];
      const a = local(x0, lo(x0, z0), z0), b = local(x1, lo(x1, z1), z1), c = local(x1, hi(x1, z1), z1), d = local(x0, hi(x0, z0), z0);
      if (out) quad(a, d, c, b, n);
      else quad(a, b, c, d, n);
    }
  };
  /** A flat ring (or disc, inner 0) at height y, facing up (or down). */
  const ringFlat = (cx: number, cz: number, inner: number, outer: number, y: number, up: boolean, segments = SEGMENTS) => {
    for (let s = 0; s < segments; s++) {
      const a0 = (s / segments) * Math.PI * 2, a1 = ((s + 1) / segments) * Math.PI * 2;
      const p = (r: number, a: number) => local(cx + r * Math.cos(a), y, cz + r * Math.sin(a));
      const n: V = up ? [0, 1, 0] : [0, -1, 0];
      if (inner <= 0) {
        if (up) tri(p(0, a0), p(outer, a1), p(outer, a0), n);
        else tri(p(0, a0), p(outer, a0), p(outer, a1), n);
      } else if (up) quad(p(inner, a0), p(inner, a1), p(outer, a1), p(outer, a0), n);
      else quad(p(inner, a0), p(outer, a0), p(outer, a1), p(inner, a1), n);
    }
  };
  /** Battlements round a drum's top edge: merlons MERLON_LENGTH along the circle, CRENEL apart. */
  const ringMerlons = (cx: number, cz: number, r: number, y: number) => {
    const count = Math.max(4, Math.floor((2 * Math.PI * r) / (MERLON_LENGTH + CRENEL)));
    const span = (MERLON_LENGTH / (2 * Math.PI * r)) * Math.PI * 2;
    const inner = Math.max(0.2, r - 0.5);
    for (let m = 0; m < count; m++) {
      const a0 = (m / count) * Math.PI * 2, a1 = a0 + span;
      const at = (rr: number, a: number, yy: number) => local(cx + rr * Math.cos(a), yy, cz + rr * Math.sin(a));
      const top = y + MERLON_HEIGHT, am = (a0 + a1) / 2;
      quad(at(r, a0, y), at(r, a0, top), at(r, a1, top), at(r, a1, y), [Math.cos(am), 0, Math.sin(am)]);
      quad(at(inner, a0, y), at(inner, a1, y), at(inner, a1, top), at(inner, a0, top), [-Math.cos(am), 0, -Math.sin(am)]);
      quad(at(inner, a0, top), at(inner, a1, top), at(r, a1, top), at(r, a0, top), [0, 1, 0]);
      quad(at(inner, a0, y), at(inner, a0, top), at(r, a0, top), at(r, a0, y), [Math.sin(a0), 0, -Math.cos(a0)]);
      quad(at(inner, a1, y), at(r, a1, y), at(r, a1, top), at(inner, a1, top), [-Math.sin(a1), 0, Math.cos(a1)]);
    }
  };

  for (const t of towers) {
    // the survey's cells inside the drum: its body, a turret over it, a hollow inside it
    const inside: { k: number; x: number; z: number; d: number; top: number }[] = [];
    for (let j = 0; j < g.rows; j++)
      for (let i = 0; i < g.cols; i++) {
        const top = g.heights[j * g.cols + i];
        if (Number.isNaN(top)) continue;
        const { x, z } = centreOf(i, j);
        const d = Math.hypot(x - t.x, z - t.z);
        if (d < t.radius) inside.push({ k: j * g.cols + i, x, z, d, top });
      }
    if (!inside.length) continue;
    const sorted = inside.map((c) => c.top).sort((a, b) => a - b);
    const top = sorted[Math.floor(sorted.length / 2)];
    const turret = inside.filter((c) => c.top > top + TURRET_OVER);
    // (its hollow: cells well under its top, or none at all, short of its wall: open down to the ground)
    const low = inside.filter((c) => c.top < top - TURRET_OVER && c.d < t.radius - 1);
    for (let j = 0; j < g.rows; j++)
      for (let i = 0; i < g.cols; i++) {
        if (!Number.isNaN(g.heights[j * g.cols + i])) continue;
        const { x, z } = centreOf(i, j);
        const d = Math.hypot(x - t.x, z - t.z);
        if (d < t.radius - 1) low.push({ k: j * g.cols + i, x, z, d, top: ground(x, z) });
      }
    const lowSet = new Set(low.map((c) => c.k));
    for (const c of inside) if (!lowSet.has(c.k)) hidden[c.k] = 1;

    const base = (x: number, z: number) => ground(x, z) - footing;
    const r = t.radius;
    // the drum's wall: battered out at its foot, then straight up to its top
    const batterTop = (x: number, z: number) => Math.min(top - 1, ground(x, z) + BATTER_UP);
    ringWall(t.x, t.z, r + BATTER, base, (x, z) => ground(x, z) + 0.3, true);
    for (let s = 0; s < SEGMENTS; s++) {
      const a0 = (s / SEGMENTS) * Math.PI * 2, a1 = ((s + 1) / SEGMENTS) * Math.PI * 2, am = (a0 + a1) / 2;
      const p = (rr: number, a: number, y: (x: number, z: number) => number) => {
        const x = t.x + rr * Math.cos(a), z = t.z + rr * Math.sin(a);
        return local(x, y(x, z), z);
      };
      const slope = Math.atan2(BATTER, BATTER_UP);
      const n: V = [Math.cos(am) * Math.cos(slope), Math.sin(slope), Math.sin(am) * Math.cos(slope)];
      const foot = (x: number, z: number) => ground(x, z) + 0.3;
      quad(p(r + BATTER, a0, foot), p(r, a0, batterTop), p(r, a1, batterTop), p(r + BATTER, a1, foot), n);
    }
    ringWall(t.x, t.z, r, batterTop, () => top, true);
    // the string course: a band round it, a little proud, a parapet's height under its top
    const band = top - 3;
    if (band - STRING_DEPTH > ground(t.x, t.z) + BATTER_UP) {
      ringWall(t.x, t.z, r + STRING_PROUD, () => band - STRING_DEPTH, () => band, true);
      ringFlat(t.x, t.z, r, r + STRING_PROUD, band, true);
      ringFlat(t.x, t.z, r, r + STRING_PROUD, band - STRING_DEPTH, false);
    }
    // its top, round its hollow if it has one (the hollow's cells drawn as the survey has them, its wall down)
    const hollow = low.length ? Math.min(r - 0.5, Math.max(...low.map((c) => c.d)) + g.cell * 0.71) : 0;
    ringFlat(t.x, t.z, hollow, r, top, true);
    if (hollow > 0) {
      const floor = Math.min(...low.map((c) => c.top));
      ringWall(t.x, t.z, hollow, () => floor, () => top, false);
    }
    ringMerlons(t.x, t.z, r, top);
    // a stair turret over it: a small drum of its own, with its own battlements
    if (turret.length) {
      const tx = turret.reduce((s, c) => s + c.x, 0) / turret.length, tz = turret.reduce((s, c) => s + c.z, 0) / turret.length;
      const tr = Math.sqrt((turret.length * g.cell * g.cell) / Math.PI);
      const tt = turret.map((c) => c.top).sort((a, b) => a - b)[Math.floor(turret.length / 2)];
      ringWall(tx, tz, tr, () => top, () => tt, true, 24);
      ringFlat(tx, tz, 0, tr, tt, true, 24);
      ringMerlons(tx, tz, tr, tt);
    }
  }

  // battlements along the high walls' outer edges: the side facing away from the castle's middle
  let mx = 0, mz = 0, n = 0;
  for (let j = 0; j < g.rows; j++)
    for (let i = 0; i < g.cols; i++)
      if (!Number.isNaN(g.heights[j * g.cols + i])) {
        const c = centreOf(i, j);
        mx += c.x;
        mz += c.z;
        n++;
      }
  mx /= n || 1;
  mz /= n || 1;
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= g.cols || j >= g.rows ? NaN : g.heights[j * g.cols + i]);
  const every = Math.round((MERLON_LENGTH + CRENEL) / g.cell), gap = Math.max(1, Math.round(CRENEL / g.cell));
  const sides: { di: number; dj: number }[] = [{ di: -1, dj: 0 }, { di: 1, dj: 0 }, { di: 0, dj: -1 }, { di: 0, dj: 1 }];
  for (let j = 0; j < g.rows; j++)
    for (let i = 0; i < g.cols; i++) {
      const k = j * g.cols + i, h = g.heights[k];
      if (Number.isNaN(h) || hidden[k]) continue;
      const c = centreOf(i, j);
      if (h - ground(c.x, c.z) < BATTLEMENTED_ABOVE) continue;
      for (const { di, dj } of sides) {
        const nh = at(i + di, j + dj);
        if (!Number.isNaN(nh) && nh > h - 3) continue; // (not an edge: walled on that side)
        if (di * (c.x - mx) + dj * (c.z - mz) <= 0) continue; // (an inner edge, to the ward)
        const along = di !== 0 ? j : i;
        if (along % every >= every - gap) continue; // (a crenel)
        const x0 = g.x + i * g.cell, z0 = g.z + j * g.cell, x1 = x0 + g.cell, z1 = z0 + g.cell, y1 = h + MERLON_HEIGHT;
        const L = (x: number, y: number, z: number) => local(x, y, z);
        quad(L(x0, y1, z0), L(x0, y1, z1), L(x1, y1, z1), L(x1, y1, z0), [0, 1, 0]);
        quad(L(x0, h, z0), L(x0, h, z1), L(x0, y1, z1), L(x0, y1, z0), [-1, 0, 0]);
        quad(L(x1, h, z1), L(x1, h, z0), L(x1, y1, z0), L(x1, y1, z1), [1, 0, 0]);
        quad(L(x1, h, z0), L(x0, h, z0), L(x0, y1, z0), L(x1, y1, z0), [0, 0, -1]);
        quad(L(x0, h, z1), L(x1, h, z1), L(x1, y1, z1), L(x0, y1, z1), [0, 0, 1]);
        break; // (one merlon a cell, at a corner too)
      }
    }
  return { hidden, positions: new Float32Array(positions), normals: new Float32Array(normals) };
}
