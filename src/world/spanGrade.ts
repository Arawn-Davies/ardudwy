import { MathUtils } from "three";
import type { Bridges } from "./bridges";

export type Approach = [x: number, z: number, height: number];
export type Span = { from: [number, number]; to: [number, number]; approaches?: [Approach, Approach] };

export function grade([[x, z, h], [endX, endZ, endH]]: [Approach, Approach]) {
  const dx = endX - x, dz = endZ - z, length = Math.hypot(dx, dz);
  return (px: number, pz: number) => {
    const distance = ((px - x) * dx + (pz - z) * dz) / length;
    const across = ((px - x) * dz - (pz - z) * dx) / length;
    if (Math.abs(across) > 11 || distance < -2 || distance > length + 2) return;
    return h + (endH - h) * MathUtils.clamp(distance / length, 0, 1);
  };
}

/** A road split into short ways over open water has no reliable ground at
 * its internal joins. Fit both lanes and footways to one shore-to-shore grade. */
export function alignSpans(roads: Bridges | undefined, spans: Span[] = []) {
  if (!roads) return;
  for (const { approaches } of spans) {
    if (!approaches) continue;
    const height = grade(approaches);
    const [[x, z], [ex, ez]] = approaches;
    const cell = (v: number) => Math.floor(v / roads.cell);
    for (let i = cell(Math.min(x, ex) - 12); i <= cell(Math.max(x, ex) + 12); i++)
      for (let j = cell(Math.min(z, ez) - 12); j <= cell(Math.max(z, ez) + 12); j++)
        for (const s of roads.cells.get(i + "_" + j) ?? []) {
          const a = height(s.ax, s.az), b = height(s.bx, s.bz);
          if (a === undefined || b === undefined) continue;
          s.ya = a;
          s.yb = b;
          s.suspended = true;
        }
  }
}
