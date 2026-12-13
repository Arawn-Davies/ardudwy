import type * as THREE from "three";
import { tileKey } from "./tileGrid";

/** Group items by the square chunk their point falls in, keeping their order. */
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
};

/** Past range by this factor, plus this many metres, a hidden chunk is freed (so a quick turn back is free). */
const FREE_FACTOR = 1.3;
const FREE_MARGIN = 150;

export function free(c: Chunk): void {
  const o = c.object;
  if (!o) return;
  c.parent.remove(o);
  o.traverse((n) => (n as THREE.Mesh).geometry?.dispose());
  c.object = undefined;
}

/**
 * Show what's in range, build up to `budget` missing chunks (nearest first) and free those left well
 * behind. Returns how many were built.
 */
export function streamChunks(chunks: Chunk[], viewerX: number, viewerZ: number, distance: number, budget: number): number {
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
    built++;
  }
  for (const c of chunks) if (c.standIn) c.standIn.visible = !(c.object && c.object.visible);
  return built;
}

/** Show the chunks within range of the viewer and hide the rest (building nothing new). */
export function updateVisibility(chunks: Chunk[], viewerX: number, viewerZ: number, distance = 1): void {
  for (const c of chunks) {
    if (c.object) c.object.visible = Math.hypot(c.x - viewerX, c.z - viewerZ) <= c.range * distance;
    if (c.standIn) c.standIn.visible = !(c.object && c.object.visible);
  }
}
