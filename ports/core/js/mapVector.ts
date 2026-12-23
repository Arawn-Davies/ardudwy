/**
 * The map in shapes, for the native ports to draw sharp at any zoom (map.bin is one picture of the whole region: 34 m
 * a pixel across six counties). Cut into square cells, each its layers of triangles (the land, sea, woods, water,
 * buildings) and of lines with a width (the roads, the coast), read as you come near. The game's MapShapes
 * (ports/core/src/mapshapes.cpp) reads what encodeCell writes.
 */
import * as THREE from "three";
import { MAP_STYLE, airfieldMap } from "../../../src/ui/minimap";

/** The layers of triangles, and of lines, by number (mapshapes.cpp has the same). */
export const FILLS = { land: 0, sea: 1, woods: 2, sand: 3, water: 4, tarmac: 5, building: 6 } as const;
export const LINES = { coast: 0, strip: 1, small: 2, road: 3, rail: 4, outline: 5 } as const;
/** The roads drawn as main ones far out (the rest thinner, as the paths are close in). */
const BIG_ROADS = /^(motorway|trunk|primary|secondary)/;
const FILL_LAYERS = 7, LINE_LAYERS = 6;

type Rect = { x0: number; z0: number; x1: number; z1: number };
export type MapLine = { ax: number; az: number; bx: number; bz: number; width: number };

/** What of a triangle (x, z three times) lies in a rectangle, as triangles. */
export function clipTriangle(t: number[], r: Rect): number[] {
  let ring = t;
  for (const [axis, at, side] of [[0, r.x0, 1], [0, r.x1, -1], [1, r.z0, 1], [1, r.z1, -1]] as const) {
    const out: number[] = [];
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const a = (ring[j + axis] - at) * side, b = (ring[i + axis] - at) * side;
      if (a >= 0 !== b >= 0) {
        const f = a / (a - b);
        out.push(ring[j] + (ring[i] - ring[j]) * f, ring[j + 1] + (ring[i + 1] - ring[j + 1]) * f);
      }
      if (b >= 0) out.push(ring[i], ring[i + 1]);
    }
    if (out.length < 6) return [];
    ring = out;
  }
  const out: number[] = [];
  for (let i = 2; i + 3 < ring.length; i += 2) {
    const [ax, az, bx, bz, cx, cz] = [ring[0], ring[1], ring[i], ring[i + 1], ring[i + 2], ring[i + 3]];
    if (Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) > 1e-6) out.push(ax, az, bx, bz, cx, cz);
  }
  return out;
}

/** What of a line lies in a rectangle, or undefined. */
export function clipLine(ax: number, az: number, bx: number, bz: number, r: Rect): [number, number, number, number] | undefined {
  let from = 0, to = 1;
  const dx = bx - ax, dz = bz - az;
  for (const [d, gap] of [[-dx, ax - r.x0], [dx, r.x1 - ax], [-dz, az - r.z0], [dz, r.z1 - az]]) {
    if (d === 0) {
      if (gap < 0) return undefined;
    } else if (d < 0) from = Math.max(from, gap / d);
    else to = Math.min(to, gap / d);
  }
  if (from >= to) return undefined;
  return [ax + dx * from, az + dz * from, ax + dx * to, az + dz * to];
}

/**
 * The part of a square of samples (`samples` a side, `step` metres apart) at or under `level`, from its corner: as
 * triangles, and the line along its edge. Between two samples the edge is where the level falls, so it runs smooth.
 */
export function areaUnder(o: { samples: number; step: number; at: (col: number, row: number) => number; level: number }): { fill: number[]; edge: number[] } {
  const { samples, step, at, level } = o;
  const h: number[] = [];
  let under = 0;
  for (let r = 0; r < samples; r++)
    for (let c = 0; c < samples; c++) {
      const v = at(c, r) - level;
      h.push(v);
      if (v <= 0) under++;
    }
  const fill: number[] = [], edge: number[] = [];
  if (!under) return { fill, edge };
  const square = (x0: number, z0: number, x1: number, z1: number) => fill.push(x0, z0, x1, z0, x1, z1, x0, z0, x1, z1, x0, z1);
  const across = (samples - 1) * step;
  if (under === h.length) {
    square(0, 0, across, across);
    return { fill, edge };
  }
  for (let r = 0; r + 1 < samples; r++) {
    let run = -1; // (squares wholly under, a row's together)
    for (let c = 0; c < samples; c++) {
      const k = r * samples + c;
      const v = c + 1 < samples ? [h[k], h[k + 1], h[k + 1 + samples], h[k + samples]] : [1, 1, 1, 1];
      const n = v.filter((x) => x <= 0).length;
      if (n === 4) {
        if (run < 0) run = c;
        continue;
      }
      if (run >= 0) square(run * step, r * step, c * step, (r + 1) * step);
      run = -1;
      if (n === 0) continue;
      const xs = [c, c + 1, c + 1, c].map((q) => q * step), zs = [r, r, r + 1, r + 1].map((q) => q * step);
      const ring: number[] = [], cuts: number[] = [];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        if (v[i] <= 0) ring.push(xs[i], zs[i]);
        if (v[i] <= 0 !== v[j] <= 0) {
          const f = v[i] / (v[i] - v[j]);
          const x = xs[i] + (xs[j] - xs[i]) * f, z = zs[i] + (zs[j] - zs[i]) * f;
          ring.push(x, z);
          cuts.push(x, z);
        }
      }
      for (let i = 2; i + 3 < ring.length; i += 2) fill.push(ring[0], ring[1], ring[i], ring[i + 1], ring[i + 2], ring[i + 3]);
      for (let i = 0; i + 3 < cuts.length; i += 4) edge.push(cuts[i], cuts[i + 1], cuts[i + 2], cuts[i + 3]);
    }
  }
  return { fill, edge };
}

export type MapWorld = {
  tileSize: number;
  tiles: { tx: number; tz: number }[];
  roads: { kind: string; width: number; points: number[] }[];
  buildings: { points: number[] }[];
  water: { points: number[]; holes?: number[][] }[];
  airfield?: Parameters<typeof airfieldMap>[0];
  rail?: number[];
  seaLevel: number;
  /** The ground's height, and its cover's class, on the i-th tile, metres from its corner (0 to tileSize). */
  height: (tile: number, x: number, z: number) => number;
  cover: (tile: number, x: number, z: number) => number;
  /** The classes that are woodland, and sand. */
  woods: number;
  sand: number;
};

const triangles = (points: number[], holes: number[][] = []): number[] => {
  const ring = (p: number[]) => Array.from({ length: p.length / 2 }, (_, i) => new THREE.Vector2(p[i * 2], p[i * 2 + 1]));
  const outer = ring(points), inner = holes.map(ring);
  const every = [outer, ...inner].flat();
  return THREE.ShapeUtils.triangulateShape(outer, inner).flatMap((t) => t.flatMap((i) => [every[i].x, every[i].y]));
};

/** A line's points with those within `off` metres of the line without them left out. */
function simpler(p: number[], off: number): number[] {
  const keep = new Set([0, p.length - 2]);
  const go = (a: number, b: number) => {
    let far = off, at = -1;
    const dx = p[b] - p[a], dz = p[b + 1] - p[a + 1], len = Math.hypot(dx, dz);
    for (let i = a + 2; i < b; i += 2) {
      const d = len ? Math.abs((p[i] - p[a]) * dz - (p[i + 1] - p[a + 1]) * dx) / len : Math.hypot(p[i] - p[a], p[i + 1] - p[a + 1]);
      if (d > far) (far = d), (at = i);
    }
    if (at >= 0) keep.add(at), go(a, at), go(at, b);
  };
  go(0, p.length - 2);
  return [...keep].sort((a, b) => a - b).flatMap((i) => [p[i], p[i + 1]]);
}

type Cell = { fills: number[][]; lines: MapLine[][] };

/**
 * The map's cells, `cell` metres across, those with any tile in them, row by row. `step`: how far apart the ground is
 * looked at. `detail`: every path and house; without, for far out: the roads for cars, and the ground built up.
 */
export function* mapCells(w: MapWorld, o: { cell: number; step: number; detail: boolean }): Generator<{ cx: number; cz: number; bytes: Uint8Array }> {
  const { cell, step } = o;
  const cells = new Map<string, Cell & { cx: number; cz: number; tiles: number[] }>();
  const of = (x: number, z: number) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
  w.tiles.forEach((t, i) => {
    const cx = Math.floor((t.tx * w.tileSize) / cell), cz = Math.floor((t.tz * w.tileSize) / cell);
    let c = cells.get(`${cx},${cz}`);
    if (!c) cells.set(`${cx},${cz}`, (c = { cx, cz, tiles: [], fills: Array.from({ length: FILL_LAYERS }, () => []), lines: Array.from({ length: LINE_LAYERS }, () => []) }));
    c.tiles.push(i);
  });
  const add = (list: number[], more: number[]) => {
    for (const v of more) list.push(v);
  };
  // every cell a box touches, with its rectangle
  const touching = (x0: number, z0: number, x1: number, z1: number, each: (c: Cell, r: Rect) => void) => {
    for (let cz = Math.floor(z0 / cell); cz <= Math.floor(z1 / cell); cz++)
      for (let cx = Math.floor(x0 / cell); cx <= Math.floor(x1 / cell); cx++) {
        const c = cells.get(`${cx},${cz}`);
        if (c) each(c, { x0: cx * cell, z0: cz * cell, x1: (cx + 1) * cell, z1: (cz + 1) * cell });
      }
  };
  const fill = (layer: number, tris: number[]) => {
    for (let i = 0; i < tris.length; i += 6) {
      const t = tris.slice(i, i + 6);
      touching(Math.min(t[0], t[2], t[4]), Math.min(t[1], t[3], t[5]), Math.max(t[0], t[2], t[4]), Math.max(t[1], t[3], t[5]), (c, r) => add(c.fills[layer], clipTriangle(t, r)));
    }
  };
  const line = (layer: number, p: number[], width: number) => {
    for (let i = 0; i + 3 < p.length; i += 2)
      touching(Math.min(p[i], p[i + 2]), Math.min(p[i + 1], p[i + 3]), Math.max(p[i], p[i + 2]), Math.max(p[i + 1], p[i + 3]), (c, r) => {
        const s = clipLine(p[i], p[i + 1], p[i + 2], p[i + 3], r);
        if (s) c.lines[layer].push({ ax: s[0], az: s[1], bx: s[2], bz: s[3], width });
      });
  };

  // a tile's ground: worked out as its cell is written, not held (a county's woods are gigabytes)
  const samples = w.tileSize / step + 1;
  const ground = (c: Cell, i: number) => {
    const x = w.tiles[i].tx * w.tileSize, z = w.tiles[i].tz * w.tileSize;
    const at = (p: number[]) => p.map((v, k) => v + (k % 2 ? z : x));
    add(c.fills[FILLS.land], at(areaUnder({ samples: 2, step: w.tileSize, at: () => -1, level: 0 }).fill));
    const sea = areaUnder({ samples, step, at: (col, row) => w.height(i, col * step, row * step), level: w.seaLevel });
    add(c.fills[FILLS.sea], at(sea.fill));
    const coast = at(sea.edge);
    for (let k = 0; k < coast.length; k += 4) c.lines[LINES.coast].push({ ax: coast[k], az: coast[k + 1], bx: coast[k + 2], bz: coast[k + 3], width: 0 });
    for (const [layer, kind] of [[FILLS.woods, w.woods], [FILLS.sand, w.sand]] as const)
      add(c.fills[layer], at(areaUnder({ samples, step, at: (col, row) => (w.cover(i, col * step, row * step) === kind ? -1 : 1), level: 0 }).fill));
  };

  // the water, the airfield, the roads, the railway
  const size = (p: number[]) => {
    let a = 0;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1];
    return Math.abs(a) / 2;
  };
  for (const wa of w.water) if (o.detail || size(wa.points) > step * step * 4) fill(FILLS.water, triangles(wa.points, wa.holes));
  const af = airfieldMap(w.airfield);
  for (const a of af.aprons) fill(FILLS.tarmac, triangles(a));
  for (const s of af.strips) line(LINES.strip, s.points, s.width);
  for (const r of w.roads) {
    const small = MAP_STYLE.small.includes(r.kind);
    if (o.detail) line(small ? LINES.small : LINES.road, r.points, r.width);
    else if (!small && r.kind !== "service") line(BIG_ROADS.test(r.kind) ? LINES.road : LINES.small, simpler(r.points, step / 8), r.width);
  }
  if (w.rail) line(LINES.rail, o.detail ? w.rail : simpler(w.rail, step / 8), 3);

  // the buildings, each with its outline; or, far out, the ground they stand on
  const buildings = [...w.buildings, ...af.hangars];
  if (o.detail)
    for (const b of buildings) {
      fill(FILLS.building, triangles(b.points));
      line(LINES.outline, [...b.points, b.points[0], b.points[1]], 0);
    }
  else {
    const built = new Map<string, number>();
    for (const b of buildings) {
      const n = b.points.length / 2;
      let x = 0, z = 0;
      for (let i = 0; i < n; i++) (x += b.points[i * 2] / n), (z += b.points[i * 2 + 1] / n);
      const k = `${Math.floor(x / step)},${Math.floor(z / step)}`;
      built.set(k, (built.get(k) ?? 0) + size(b.points));
    }
    for (const [k, a] of built) {
      if (a < step * step * 0.12) continue;
      const [x, z] = k.split(",").map((v) => Number(v) * step);
      const c = cells.get(of(x, z));
      if (c) c.fills[FILLS.building].push(x, z, x + step, z, x + step, z + step, x, z, x + step, z + step, x, z + step);
    }
  }
  for (const [k, c] of [...cells].sort(([, a], [, b]) => a.cz - b.cz || a.cx - b.cx)) {
    for (const i of c.tiles) ground(c, i);
    yield { cx: c.cx, cz: c.cz, bytes: encodeCell(c, c.cx, c.cz, cell) };
    cells.delete(k);
  }
}

/** A cell's steps to the metre: fine enough that none shows, and twice the cell in reach either way. */
const stepsOf = (cell: number) => 16384 / cell;

/**
 * A cell as bytes: a u32 count for each layer of triangles (its corners) and of lines; then each layer's corners, i16
 * x and z; then each layer's lines, i16 ax, az, bx, bz and u16 width in 1/16 m, and two bytes over. From its middle.
 */
function encodeCell(c: Cell, cx: number, cz: number, cell: number): Uint8Array {
  const k = stepsOf(cell), mx = (cx + 0.5) * cell, mz = (cz + 0.5) * cell;
  const corners = c.fills.reduce((s, f) => s + f.length / 2, 0), lines = c.lines.reduce((s, l) => s + l.length, 0);
  const head = (FILL_LAYERS + LINE_LAYERS) * 4;
  const v = new DataView(new ArrayBuffer(head + corners * 4 + lines * 12));
  c.fills.forEach((f, i) => v.setUint32(i * 4, f.length / 2, true));
  c.lines.forEach((l, i) => v.setUint32((FILL_LAYERS + i) * 4, l.length, true));
  let at = head;
  const put = (metres: number) => {
    v.setInt16(at, Math.max(-32768, Math.min(32767, Math.round(metres * k))), true);
    at += 2;
  };
  for (const f of c.fills) for (let i = 0; i < f.length; i += 2) put(f[i] - mx), put(f[i + 1] - mz);
  for (const l of c.lines)
    for (const s of l) {
      put(s.ax - mx), put(s.az - mz), put(s.bx - mx), put(s.bz - mz);
      v.setUint16(at, Math.min(65535, Math.round(s.width * 16)), true);
      at += 4;
    }
  return new Uint8Array(v.buffer);
}

/** encodeCell's bytes back as the shapes (the tests'). */
export function decodeCell(bytes: Uint8Array, cx: number, cz: number, cell: number): Cell {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const k = stepsOf(cell), mx = (cx + 0.5) * cell, mz = (cz + 0.5) * cell;
  let at = (FILL_LAYERS + LINE_LAYERS) * 4;
  const get = (middle: number) => {
    at += 2;
    return v.getInt16(at - 2, true) / k + middle;
  };
  const fills = Array.from({ length: FILL_LAYERS }, (_, i) => Array.from({ length: v.getUint32(i * 4, true) }, () => [get(mx), get(mz)]).flat());
  const lines = Array.from({ length: LINE_LAYERS }, (_, i) =>
    Array.from({ length: v.getUint32((FILL_LAYERS + i) * 4, true) }, () => {
      const s = { ax: get(mx), az: get(mz), bx: get(mx), bz: get(mz), width: v.getUint16(at, true) / 16 };
      at += 4;
      return s;
    }),
  );
  return { fills, lines };
}
