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

/** Something drawn only when the viewer is within `range` metres of (x, z). */
export type Chunk = { object: THREE.Object3D; x: number; z: number; range: number };

/** Show the chunks within range of the viewer and hide the rest. */
export function updateVisibility(chunks: Chunk[], viewerX: number, viewerZ: number, distance = 1): void {
  for (const c of chunks) {
    c.object.visible = Math.hypot(c.x - viewerX, c.z - viewerZ) <= c.range * distance;
  }
}
