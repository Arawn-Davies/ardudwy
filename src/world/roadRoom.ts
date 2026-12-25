import { type Job, finish } from "../shared/slices";
import { cellKey } from "./barriers";

/** Roads you drive (a door's flight of steps must stop short of them). */
const DRIVABLE = new Set(["trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "living_street", "service"]);
const CELL = 16;

/**
 * The room in front of a door: metres from (x, z) to the nearest drivable road's (or, asked, any way's: a footway,
 * a path, public steps) edge (its middle less half its
 * width), 0 on one, and that edge's nearest point; `reach` and no edge where none is that near. Indexed by grid,
 * for every door in the map.
 */
type RoadRoom = (x: number, z: number) => { room: number; edge?: { x: number; z: number } };
export const roadRoom = (...of: Parameters<typeof roadRoomJob>): RoadRoom => finish(roadRoomJob(...of));

/** roadRoom's index made a few roads at a time (slices.ts). */
export function* roadRoomJob(roads: { kind: string; width: number; points: number[] }[], reach: number, which: "drivable" | "every way" = "drivable"): Job<RoadRoom> {
  const cells = new Map<number, number[][]>(); // each a segment: x0, z0, x1, z1, half
  let done = 0;
  for (const r of roads) {
    if (++done % 100 === 0) yield;
    if (which === "drivable" && !DRIVABLE.has(r.kind)) continue;
    const p = r.points;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const seg = [p[i], p[i + 1], p[i + 2], p[i + 3], r.width / 2];
      const pad = reach + seg[4];
      for (let cx = Math.floor((Math.min(seg[0], seg[2]) - pad) / CELL); cx <= Math.floor((Math.max(seg[0], seg[2]) + pad) / CELL); cx++)
        for (let cz = Math.floor((Math.min(seg[1], seg[3]) - pad) / CELL); cz <= Math.floor((Math.max(seg[1], seg[3]) + pad) / CELL); cz++) {
          const k = cellKey(cx, cz);
          const list = cells.get(k);
          if (list) list.push(seg);
          else cells.set(k, [seg]);
        }
    }
  }
  return (x, z) => {
    let room = reach;
    let edge: { x: number; z: number } | undefined;
    for (const [x0, z0, x1, z1, half] of cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / l2));
      const mx = x0 + dx * t, mz = z0 + dz * t;
      const d = Math.hypot(mx - x, mz - z);
      if (d - half >= room) continue;
      room = Math.max(0, d - half);
      // (the edge: from the middle, half the width towards (x, z); the middle itself if (x, z) is on it)
      edge = d > half ? { x: mx + ((x - mx) / d) * half, z: mz + ((z - mz) / d) * half } : { x, z };
    }
    return { room, edge };
  };
}
