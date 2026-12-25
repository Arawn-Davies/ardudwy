import { type Job, finish } from "../shared/slices";
import type * as THREE from "three";
import { tileKey } from "./tileGrid";

/** Group items by the square chunk their point falls in, keeping their order. */
/** Plants as (x, z, value) triples grouped by chunk, each chunk's in their order: groupByChunk's grouping, without
 * an object or a key string a plant (a county's million trees laid out in one frame cost half a second that way). */
export const groupPointsByChunk = (pts: Float32Array, size: number): Map<string, Float32Array> => finish(pointsByChunkJob(pts, size));

/** groupPointsByChunk a few thousand at a time (slices.ts). */
export function* pointsByChunkJob(pts: Float32Array, size: number): Job<Map<string, Float32Array>> {
  const n = pts.length / 3;
  const cell = new Int32Array(n * 2);
  const counts = new Map<number, { cx: number; cz: number; n: number; at: number }>();
  const id = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768); // (chunk indices within ±32768)
  for (let i = 0; i < n; i++) {
    if (i % 5000 === 4999) yield;
    const cx = Math.floor(pts[i * 3] / size), cz = Math.floor(pts[i * 3 + 1] / size);
    cell[i * 2] = cx;
    cell[i * 2 + 1] = cz;
    const k = id(cx, cz);
    const c = counts.get(k);
    if (c) c.n++;
    else counts.set(k, { cx, cz, n: 1, at: 0 });
  }
  const out = new Map<string, Float32Array>();
  const arrays = new Map<number, Float32Array>();
  for (const [k, c] of counts) {
    const a = new Float32Array(c.n * 3);
    arrays.set(k, a);
    out.set(tileKey(c.cx, c.cz), a);
  }
  for (let i = 0; i < n; i++) {
    if (i % 5000 === 4999) yield;
    const k = id(cell[i * 2], cell[i * 2 + 1]);
    const c = counts.get(k)!;
    arrays.get(k)!.set(pts.subarray(i * 3, i * 3 + 3), c.at * 3);
    c.at++;
  }
  return out;
}

export function groupByChunk<T>(
  items: T[],
  pointOf: (item: T) => { x: number; z: number },
  size: number,
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const p = pointOf(item);
    const key = tileKey(Math.floor(p.x / size), Math.floor(p.z / size));
    const list = groups.get(key);
    if (list) list.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

/**
 * Something drawn only when the viewer is within `range` metres of (x, z). It is built (`build`) when the
 * viewer first comes in range, added to `parent`, and freed again once the viewer is well past it, so
 * only the neighbourhood is ever held in memory. A `standIn` (a tile's coarse ground) is shown
 * wherever the chunk itself isn't drawn.
 */
export type Chunk = {
  build: () => THREE.Object3D;
  parent: THREE.Object3D;
  x: number;
  z: number;
  range: number;
  standIn?: THREE.Object3D;
  object?: THREE.Object3D;
  /** Whether it can be built yet (its ground's detailed heights have arrived); always, if absent. */
  ready?: () => boolean;
  /** The tile whose ground it stands on: built before that tile's detailed heights came, it's rebuilt then. */
  tile?: string;
  /** Every tile it stands on, where that's more than one (a building across a tile's edge): rebuilt when any
   * of their detailed heights come. */
  tiles?: Set<string>;
  /** A cheaper form shown beyond `range`, out to its own: made when first wanted, let go well past it (a city's
   * buildings as plain blocks: windows and doors a kilometre off were millions of triangles nobody could see). */
  far?: { build: () => THREE.Object3D; range: number; object?: THREE.Object3D };
};

/**
 * Scenery that never moves (the ground, the buildings, the roads): its matrices worked out once, here, and
 * the scene's update each frame skips it. Left to three.js, every one of the 6,000 objects in the world
 * had its matrices rebuilt and multiplied out every frame, for nothing (a tenth of the frame).
 */
export function freeze(o: THREE.Object3D): void {
  o.updateMatrixWorld(true);
  o.traverse((n) => {
    n.matrixAutoUpdate = false;
  });
  o.matrixWorldAutoUpdate = false;
}

/** Past range by this factor, plus this many metres, a hidden chunk is freed (so a quick turn back is free). */
const FREE_FACTOR = 1.3;
const FREE_MARGIN = 150;

export function free(c: Chunk): void {
  const o = c.object;
  if (o) {
    c.parent.remove(o);
    o.traverse((n) => (n as THREE.Mesh).geometry?.dispose());
    c.object = undefined;
  }
  freeFar(c);
}

/** Let go of a chunk's far form. */
function freeFar(c: Chunk): void {
  const f = c.far?.object;
  if (!f || !c.far) return;
  c.parent.remove(f);
  f.traverse((n) => (n as THREE.Mesh).geometry?.dispose());
  c.far.object = undefined;
}

/** Metres on a side of the index's cells. */
const INDEX_CELL = 512;

/**
 * The world's chunks, indexed by where they are as they're added and taken out (`push`, `splice`: the only ways the
 * world changes its list), so streaming looks only at those near the viewer and those built, never every chunk in
 * the map. Each frame's work then grows with what's near, not with the map's size.
 */
export class ChunkList extends Array<Chunk> {
  // (slice, map, filter and the rest give plain arrays, not more indexed lists)
  static get [Symbol.species]() {
    return Array;
  }
  private cells = new Map<string, Set<Chunk>>();
  /** Each chunk's place in the order it was added: ties in distance are built in that order, as the list's. */
  readonly order = new Map<Chunk, number>();
  private added = 0;
  /** The furthest any chunk is drawn from, at distance 1. */
  maxRange = 0;
  /** The chunks built (shown or hidden): looked at however far off, to be hidden and freed. */
  readonly live = new Set<Chunk>();

  private cellOf(x: number, z: number): string {
    return tileKey(Math.floor(x / INDEX_CELL), Math.floor(z / INDEX_CELL));
  }
  private add(c: Chunk): void {
    const k = this.cellOf(c.x, c.z);
    const cell = this.cells.get(k);
    if (cell) cell.add(c);
    else this.cells.set(k, new Set([c]));
    this.order.set(c, this.added++);
    this.maxRange = Math.max(this.maxRange, c.range, c.far?.range ?? 0);
    if (c.object) this.live.add(c);
  }
  private drop(c: Chunk): void {
    this.cells.get(this.cellOf(c.x, c.z))?.delete(c);
    this.order.delete(c);
    this.live.delete(c);
  }
  override push(...items: Chunk[]): number {
    for (const c of items) this.add(c);
    return super.push(...items);
  }
  override splice(start: number, deleteCount?: number, ...items: Chunk[]): Chunk[] {
    const removed = deleteCount === undefined ? super.splice(start) : super.splice(start, deleteCount, ...items);
    for (const c of removed) this.drop(c);
    for (const c of items) this.add(c);
    return removed;
  }
  /** Take out every chunk in `gone` at once (one pass; a splice each was a layer's worth of passes), the rest
   * keeping their order. */
  removeAll(gone: Set<Chunk>): void {
    let w = 0;
    for (let r = 0; r < this.length; r++) {
      const c = this[r];
      if (gone.has(c)) this.drop(c);
      else this[w++] = c;
    }
    this.length = w;
  }
  /** The chunks within `reach` metres' square of (x, z), and every one built. */
  near(x: number, z: number, reach: number): Set<Chunk> {
    const out = new Set<Chunk>(this.live);
    for (let cx = Math.floor((x - reach) / INDEX_CELL); cx <= Math.floor((x + reach) / INDEX_CELL); cx++)
      for (let cz = Math.floor((z - reach) / INDEX_CELL); cz <= Math.floor((z + reach) / INDEX_CELL); cz++)
        for (const c of this.cells.get(tileKey(cx, cz)) ?? []) out.add(c);
    return out;
  }
}

/**
 * Show what's in range, build up to `budget` missing chunks (nearest first) and free those left well
 * behind. Returns how many were built. A `ChunkList` is looked through by its index (only what's near, and
 * what's built); a plain list, chunk by chunk.
 */
export function streamChunks(chunks: Chunk[], viewerX: number, viewerZ: number, distance: number, budget: number): number {
  if (chunks instanceof ChunkList) return streamIndexed(chunks, viewerX, viewerZ, distance, budget);
  const wanted: { c: Chunk; d: number }[] = [];
  for (const c of chunks) {
    const d = Math.hypot(c.x - viewerX, c.z - viewerZ);
    const reach = c.range * distance;
    if (d <= reach) {
      if (c.object) c.object.visible = true;
      else if (!c.ready || c.ready()) wanted.push({ c, d });
    } else if (c.object) {
      if (d > reach * FREE_FACTOR + FREE_MARGIN) free(c);
      else c.object.visible = false;
    }
  }
  wanted.sort((a, b) => a.d - b.d);
  let built = 0;
  for (const { c } of wanted) {
    if (built >= budget) break;
    c.object = c.build();
    c.parent.add(c.object);
    freeze(c.object);
    built++;
  }
  for (const c of chunks) if (c.standIn) c.standIn.visible = !(c.object && c.object.visible);
  return built;
}

/** streamChunks over an indexed list: the same, looking only at the chunks near enough to matter. */
function streamIndexed(chunks: ChunkList, viewerX: number, viewerZ: number, distance: number, budget: number): number {
  // (nothing further than this is shown, or kept: a chunk past it that's built is in `live`)
  const looked = chunks.near(viewerX, viewerZ, chunks.maxRange * distance * FREE_FACTOR + FREE_MARGIN);
  const wanted: { c: Chunk; d: number }[] = [];
  const farWanted: { c: Chunk; d: number }[] = [];
  for (const c of looked) {
    const d = Math.hypot(c.x - viewerX, c.z - viewerZ);
    const reach = c.range * distance;
    if (d <= reach) {
      if (c.object) c.object.visible = true;
      else if (!c.ready || c.ready()) wanted.push({ c, d });
    } else if (c.object) {
      if (d > reach * FREE_FACTOR + FREE_MARGIN) {
        const o = c.object;
        c.parent.remove(o);
        o.traverse((n) => (n as THREE.Mesh).geometry?.dispose());
        c.object = undefined;
      } else c.object.visible = false;
    }
    if (c.far) {
      const farReach = c.far.range * distance;
      if (d > reach && d <= farReach && !c.far.object && (!c.ready || c.ready())) farWanted.push({ c, d });
      else if (c.far.object && d > farReach * FREE_FACTOR + FREE_MARGIN) freeFar(c);
    }
    if (!c.object && !c.far?.object) chunks.live.delete(c);
  }
  // nearest first; at the same distance, in the order they were added (as the list's own order)
  wanted.sort((a, b) => a.d - b.d || chunks.order.get(a.c)! - chunks.order.get(b.c)!);
  let built = 0;
  for (const { c } of wanted) {
    if (built >= budget) break;
    c.object = c.build();
    c.parent.add(c.object);
    freeze(c.object);
    chunks.live.add(c);
    built++;
  }
  // the far forms wanted, nearest first, in what's left of the budget
  farWanted.sort((a, b) => a.d - b.d || chunks.order.get(a.c)! - chunks.order.get(b.c)!);
  for (const { c } of farWanted) {
    if (built >= budget) break;
    c.far!.object = c.far!.build();
    c.parent.add(c.far!.object);
    freeze(c.far!.object);
    chunks.live.add(c);
    built++;
  }
  // (a stand-in's shown wherever its chunk isn't: only those looked at can have changed; a far form wherever its
  // chunk isn't shown in full and it's within its own range)
  for (const c of looked) {
    if (c.standIn) c.standIn.visible = !(c.object && c.object.visible);
    if (c.far?.object) c.far.object.visible = !(c.object && c.object.visible) && Math.hypot(c.x - viewerX, c.z - viewerZ) <= c.far.range * distance;
  }
  return built;
}

/** Show the chunks within range of the viewer and hide the rest (building nothing new). */
export function updateVisibility(chunks: Chunk[], viewerX: number, viewerZ: number, distance = 1): void {
  for (const c of chunks) {
    if (c.object) c.object.visible = Math.hypot(c.x - viewerX, c.z - viewerZ) <= c.range * distance;
    if (c.standIn) c.standIn.visible = !(c.object && c.object.visible);
  }
}

/**
 * A line cut where it crosses from one `size`-metre tile into the next: pieces wholly inside a tile,
 * each with that tile's key, joining end to end. (A road kilometres long is then drawn tile by tile
 * as you come to it, not all or nothing with the tile it happens to start in.)
 */
export function splitAtTiles(points: number[], size: number): { key: string; points: number[] }[] {
  const out: { key: string; points: number[] }[] = [];
  const tile = (x: number, z: number) => tileKey(Math.floor(x / size), Math.floor(z / size));
  let current: number[] = [points[0], points[1]];
  let key = tile(points[0], points[1]);
  for (let i = 0; i + 3 < points.length; i += 2) {
    const ax = points[i], az = points[i + 1], bx = points[i + 2], bz = points[i + 3];
    // where this stretch crosses grid lines, in order along it
    const cuts: number[] = [];
    for (const [a, b] of [[ax, bx], [az, bz]] as const) {
      if (a === b) continue;
      const lo = Math.min(a, b), hi = Math.max(a, b);
      for (let g = Math.ceil(lo / size) * size; g < hi; g += size) if (g > lo) cuts.push((g - a) / (b - a));
    }
    cuts.sort((p, q) => p - q);
    for (const t of cuts) {
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      current.push(x, z);
      if (current.length >= 4) out.push({ key, points: current });
      // the next tile: decided a hair past the cut
      key = tile(ax + (bx - ax) * Math.min(1, t + 1e-6), az + (bz - az) * Math.min(1, t + 1e-6));
      current = [x, z];
    }
    current.push(bx, bz);
  }
  if (current.length >= 4) out.push({ key, points: current });
  return out;
}
