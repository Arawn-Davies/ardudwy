/**
 * The map's road labels, as both maps draw them (the web game's src/ui/minimap.ts; the native ports' through the
 * port's mapRoadLabels): each named street named along itself, upright, at a stretch straight enough to carry
 * its name; each numbered road's shield (A496 green on the main roads, B4573 white). Pure: the drawers measure the
 * text and keep labels from landing on one another.
 */
import { boundsOf, spatialCells } from "../world/spatialCells";
import type { Lang } from "./lang";

/** Further across than this (metres) the map names no streets... */
export const NAME_RANGE = 2500;
/** ...and further than this, no road numbers either. */
export const SHIELD_RANGE = 12000;
/** A name repeated along its street no nearer than this (pixels) to where it already is; a shield the same. */
const NAME_SPACING = 250;
const SHIELD_SPACING = 200;
/** A stretch bending more than this off its first piece's line is two stretches. */
const BEND = (25 * Math.PI) / 180;
const MAIN = new Set(["motorway", "trunk", "primary"]);
const RANK: Record<string, number> = { motorway: 0, trunk: 1, primary: 2, secondary: 3, tertiary: 4 };

export type LabelRoad = { id: string; kind: string; width: number; name?: string; nameCy?: string; ref?: string; points: number[] };
export const localRoads = spatialCells<LabelRoad>(512, (r) => boundsOf(r.points));
export type RoadLabel = { text: string; px: number; py: number; angle: number; shield?: "green" | "white" };
export type MapView = { centre: { x: number; z: number }; range: number; size: number };

/** The labels for the roads on a map of `view` (`range` metres across `size` pixels), in `lang`; `measure` gives
 * a name's width in pixels. Shields first, then the names, the bigger roads' first (they win any argument over
 * space). */
export function labelRoads(roads: LabelRoad[], view: MapView, lang: Lang, measure: (text: string) => number): RoadLabel[] {
  if (view.range > SHIELD_RANGE) return [];
  const k = view.size / view.range;
  const px = (x: number) => view.size / 2 + (x - view.centre.x) * k;
  const py = (z: number) => view.size / 2 + (z - view.centre.z) * k;
  const inView = (x: number, y: number) => x >= 0 && y >= 0 && x <= view.size && y <= view.size;
  const shields: RoadLabel[] = [];
  const names: (RoadLabel & { rank: number })[] = [];
  const near = (list: RoadLabel[], text: string, x: number, y: number, d: number) => list.some((l) => l.text === text && Math.hypot(l.px - x, l.py - y) < d);

  for (const r of localRoads(roads, view.centre.x, view.centre.z, view.range / 2)) {
    const p = r.points;
    if (r.ref) {
      // at the middle of the road, by length
      let total = 0;
      for (let i = 2; i < p.length; i += 2) total += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      const mid = pointAlong(p, total / 2);
      const x = px(mid[0]), y = py(mid[1]);
      if (inView(x, y) && !near(shields, r.ref, x, y, SHIELD_SPACING)) shields.push({ text: r.ref, px: x, py: y, angle: 0, shield: MAIN.has(r.kind) ? "green" : "white" });
    }
    const text = lang === "cy" ? (r.nameCy ?? r.name) : (r.name ?? r.nameCy);
    if (!text || view.range > NAME_RANGE) continue;

    // the longest stretch that keeps near its first piece's line
    let best: { from: number; to: number; length: number } | undefined;
    for (let i = 0; i + 2 < p.length; ) {
      const a0 = Math.atan2(p[i + 3] - p[i + 1], p[i + 2] - p[i]);
      let j = i, length = 0;
      while (j + 2 < p.length) {
        const a = Math.atan2(p[j + 3] - p[j + 1], p[j + 2] - p[j]);
        if (Math.abs(wrap(a - a0)) > BEND) break;
        length += Math.hypot(p[j + 2] - p[j], p[j + 3] - p[j + 1]) * k;
        j += 2;
      }
      if (!best || length > best.length) best = { from: i, to: j, length };
      i = j === i ? i + 2 : j;
    }
    if (!best) continue;
    const run = p.slice(best.from, best.to + 2);
    const mid = pointAlong(run, best.length / k / 2);
    const x = px(mid[0]), y = py(mid[1]);
    if (!inView(x, y) || near(names, text, x, y, NAME_SPACING) || best.length < measure(text) + 16) continue;
    const angle = upright(Math.atan2(run[run.length - 1] - run[1], run[run.length - 2] - run[0]));
    names.push({ text, px: x, py: y, angle, rank: RANK[r.kind] ?? 5 });
  }
  names.sort((a, b) => a.rank - b.rank);
  return [...shields, ...names.map(({ rank: _, ...l }) => l)];
}

/** The point `d` metres along a polyline (x, z pairs). */
function pointAlong(p: number[], d: number): [number, number] {
  for (let i = 2; i < p.length; i += 2) {
    const s = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    if (d <= s && s > 0) return [p[i - 2] + ((p[i] - p[i - 2]) * d) / s, p[i - 1] + ((p[i + 1] - p[i - 1]) * d) / s];
    d -= s;
  }
  return [p[p.length - 2], p[p.length - 1]];
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** An angle turned to read left to right: within (-90°, 90°]. */
function upright(a: number): number {
  let u = wrap(a);
  if (u > Math.PI / 2 + 1e-9) u -= Math.PI;
  else if (u <= -Math.PI / 2 + 1e-9) u += Math.PI;
  return u;
}
