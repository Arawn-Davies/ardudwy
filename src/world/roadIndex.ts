import { type Road, surfaceOf } from "./roads";
import { batches, finish, type Job } from "../shared/slices";
import { tileKey } from "./tileGrid";

type Segment = { ax: number; az: number; bx: number; bz: number; half: number };
/** Carriageways a car can drive on, found by chunk. */
export type RoadIndex = { size: number; chunks: Map<string, Segment[]> };

/** Index the roads and tracks (not footpaths or steps) by the chunks they pass through. */
export const buildRoadIndex = (roads: Road[], size: number): RoadIndex => finish(roadIndexJob(roads, size));
/** buildRoadIndex a few roads at a time (slices.ts). */
export function* roadIndexJob(roads: Road[], size: number): Job<RoadIndex> {
  const chunks = new Map<string, Segment[]>();
  const file = (road: Road) => {
    if (surfaceOf(road.kind) === "path") return;
    const half = road.width / 2;
    for (let i = 0; i + 3 < road.points.length; i += 2) {
      const seg = { ax: road.points[i], az: road.points[i + 1], bx: road.points[i + 2], bz: road.points[i + 3], half };
      const x0 = Math.floor((Math.min(seg.ax, seg.bx) - half) / size);
      const x1 = Math.floor((Math.max(seg.ax, seg.bx) + half) / size);
      const z0 = Math.floor((Math.min(seg.az, seg.bz) - half) / size);
      const z1 = Math.floor((Math.max(seg.az, seg.bz) + half) / size);
      for (let cx = x0; cx <= x1; cx++) {
        for (let cz = z0; cz <= z1; cz++) {
          const key = tileKey(cx, cz);
          const list = chunks.get(key);
          if (list) list.push(seg);
          else chunks.set(key, [seg]);
        }
      }
    }
  };
  yield* batches(roads, 40, (some) => some.forEach(file));
  return { size, chunks };
}

/** Whether (x, z) is on a carriageway. */
export function onRoad(x: number, z: number, index: RoadIndex): boolean {
  const list = index.chunks.get(tileKey(Math.floor(x / index.size), Math.floor(z / index.size)));
  if (!list) return false;
  for (const s of list) {
    const ex = s.bx - s.ax;
    const ez = s.bz - s.az;
    const len2 = ex * ex + ez * ez;
    const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - s.ax) * ex + (z - s.az) * ez) / len2));
    if (Math.hypot(x - s.ax - ex * t, z - s.az - ez * t) <= s.half) return true;
  }
  return false;
}
