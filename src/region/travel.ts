/**
 * Going from one region to another (the regions roadmap, Phase 4): no land joins them, so you fly. Past a region's
 * edge towards a neighbour (its pack's `neighbours`), the game fades, says where you're flying, and opens the
 * other region, where you arrive in the air on approach to its airfield. What carries across (money, wanted level,
 * the time and weather, the plane) is handed over through the page's session (carry, carried).
 */

import { appearanceFrom, type Appearance } from "../npc/appearance";

/** A region reached from this one: leaving past an edge, in the air; arriving on approach to its airfield. */
export type Neighbour = {
  region: string;
  /** The edge you leave by, and where it is: world metres, x for east and west, z for north and south (z grows
   * southward). */
  leave: { edge: "east" | "west" | "north" | "south"; at: number };
  /** How far out along its longest runway's line you arrive, and how high (metres above its ground). */
  arrive: { out: number; height: number };
  /** What's said as you go ("Flying east"). */
  scene: { en: string; cy?: string };
};

/** The neighbour you're leaving for, flying at (x, z), if you've crossed its edge (only in the air). */
export function leaving(neighbours: Neighbour[], x: number, z: number, flying: boolean): Neighbour | undefined {
  if (!flying) return undefined;
  return neighbours.find(({ leave: { edge, at } }) => (edge === "east" ? x > at : edge === "west" ? x < at : edge === "north" ? z < at : z > at));
}

/** Where you arrive: `out` metres beyond the start of the longest runway along its line, `height` up, heading
 * down it (heading as the aircraft's: facing (-sin, -cos)). None without a runway. */
export function approach(runways: { points: number[] }[], out: number, height: number): { x: number; z: number; height: number; heading: number } | undefined {
  let best: { points: number[]; len: number } | undefined;
  for (const r of runways) {
    const p = r.points;
    if (p.length < 4) continue;
    const len = Math.hypot(p[p.length - 2] - p[0], p[p.length - 1] - p[1]);
    if (!best || len > best.len) best = { points: p, len };
  }
  if (!best || best.len === 0) return undefined;
  const p = best.points;
  const ux = (p[p.length - 2] - p[0]) / best.len, uz = (p[p.length - 1] - p[1]) / best.len;
  return { x: p[0] - ux * out, z: p[1] - uz * out, height, heading: Math.atan2(-ux, -uz) };
}

/** What carries across. */
export type Carried = { appearance?: Appearance; from: string; to: string; cash: number; wanted: number; minutes: number; day: number; weather: string; kind: string; out: number; height: number };

/** Where it's kept between the two pages (sessionStorage). */
export const TRAVEL_KEY = "ardudwy.travel";
/** How long it's good for, milliseconds: the next page opens in moments; one opened much later isn't arriving. */
const FRESH = 5 * 60_000;

export function carry(c: Carried, now: number): string {
  return JSON.stringify({ ...c, at: now });
}

/** What was carried for `region` (from `text`, as kept), if it's for here and fresh; else undefined. */
export function carried(text: string | null | undefined, region: string, now: number): Carried | undefined {
  if (!text) return undefined;
  try {
    const j = JSON.parse(text) as Partial<Carried> & { at?: unknown };
    const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
    const str = (v: unknown) => typeof v === "string";
    if (j.to !== region || !num(j.at) || now - (j.at as number) > FRESH || now < (j.at as number)) return undefined;
    if (!str(j.from) || !num(j.cash) || !num(j.wanted) || !num(j.minutes) || !num(j.day) || !str(j.weather) || !str(j.kind) || !num(j.out) || !num(j.height)) return undefined;
    return { ...(j.appearance ? {appearance:appearanceFrom(j.appearance)} : {}), from: j.from!, to: j.to, cash: j.cash!, wanted: j.wanted!, minutes: j.minutes!, day: j.day!, weather: j.weather!, kind: j.kind!, out: j.out!, height: j.height! };
  } catch {
    return undefined;
  }
}
