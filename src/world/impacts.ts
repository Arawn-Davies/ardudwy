import { quakeForce } from "./disasters";
import type { Building } from "./buildings";
import { facadeLayout, type Opening } from "./facades";
import { boundsOf, spatialCells } from "./spatialCells";
import { damagedPanes, MAX_PANES } from "./glass";

type Point = { x: number; y: number; z: number };
const nearby = spatialCells<Building>(32, (b) => boundsOf(b.points));

/** A ring of facade openings, independent of streamed meshes. No geometry rebuild when hit. */
export function windowDamage(buffer = damagedPanes, shatter?: (x: number, y: number, z: number) => void) {
  buffer.fill(0);
  let next = 0;
  function mark(w: Opening, broken: boolean, hit: Point) {
    const y = (w.y0 + w.y1) / 2;
    let i = 0;
    for (; i < buffer.length && buffer[i + 3]; i += 8) {
      if (Math.abs(buffer[i] - w.x) < 0.05 && Math.abs(buffer[i + 1] - y) < 0.05 && Math.abs(buffer[i + 2] - w.z) < 0.05) {
        if (!broken || buffer[i + 3] < 0) return false;
        break;
      }
    }
    if (i === buffer.length || !buffer[i + 3]) {
      i = next * 8;
      next = (next + 1) % MAX_PANES;
    }
    const along = (hit.x - w.x) * w.ux + (hit.z - w.z) * w.uz;
    buffer.set(
      [w.x, y, w.z, ((broken ? -1 : 1) * w.w) / 2, w.ux, w.uz, (w.y1 - w.y0) / 2, Math.max(-w.w * 0.4, Math.min(w.w * 0.4, along))],
      i,
    );
    if (broken) shatter?.(w.x + w.nx * 0.18, y, w.z + w.nz * 0.18);
    return true;
  }
  const impact = (hit: Point, speed: number, buildings: Building[], ground: (x: number, z: number) => number, shot = false) => {
    if (!shot && speed < 1.5) return;
    let best: Opening | undefined,
      row: Opening[] = [];
    let distance = Infinity;
    for (const b of nearby(buildings, hit.x, hit.z, 1)) {
      const box = boundsOf(b.points);
      if (hit.x < box.x0 - 0.25 || hit.x > box.x1 + 0.25 || hit.z < box.z0 - 0.25 || hit.z > box.z1 + 0.25) continue;
      const { windows } = facadeLayout(b, ground);
      for (const w of windows) {
        const dx = hit.x - w.x,
          dz = hit.z - w.z;
        const d = Math.abs(dx * w.nx + dz * w.nz);
        if (d > 0.22 || d >= distance || Math.abs(dx * w.ux + dz * w.uz) > w.w / 2 + (shot ? 0 : 0.58)) continue;
        if (hit.y < w.y0 - (shot ? 0 : 0.32) || hit.y > w.y1) continue;
        best = w;
        row = windows;
        distance = d;
      }
    }
    if (!best) return;
    const broken = shot || speed >= 6;
    const changed = mark(best, broken, hit);
    if (!shot && speed >= 17)
      for (const w of row) {
        if (w !== best && w.wall === best.wall && Math.abs(w.y0 - best.y0) < 0.5 && Math.abs(w.along - best.along) < 4.5)
          mark(w, false, hit);
      }
    return changed ? (broken ? "shatter" : "crack") : undefined;
  };
  function blast(origin: Point, buildings: Building[], ground: (x: number, z: number) => number, magnitude?: number) {
    const radius = magnitude === undefined ? 12 : Math.min(90, quakeForce(magnitude, 0) / 0.3);
    if (!radius) return;
    const panes: { w: Opening; d: number }[] = [];
    for (const b of nearby(buildings, origin.x, origin.z, radius)) {
      const box = boundsOf(b.points);
      if (origin.x < box.x0 - radius || origin.x > box.x1 + radius || origin.z < box.z0 - radius || origin.z > box.z1 + radius) continue;
      for (const w of facadeLayout(b, ground).windows) {
        const dx = origin.x - w.x, dz = origin.z - w.z;
        if (magnitude === undefined && dx * w.nx + dz * w.nz <= 0) continue;
        const d = Math.hypot(dx, dz, origin.y - (w.y0 + w.y1) / 2);
        if (d < radius && (magnitude === undefined || quakeForce(magnitude, d) >= 3)) panes.push({ w, d });
      }
    }
    panes.sort((a, b) => a.d - b.d);
    for (const { w, d } of panes.slice(0, MAX_PANES)) mark(w, magnitude === undefined ? d < 6 : quakeForce(magnitude, d) >= 12, origin);
  }
  return Object.assign(impact, { blast });
}
