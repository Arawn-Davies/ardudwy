/**
 * Finding a place by name on the large map: what you type matched against the region's places (places.json),
 * without accents, case or the kind of apostrophe ("caersws" finds Caersŵs, "cae'r" Cae’r Gors). Pure; the map
 * draws the box and the list.
 */

import { placeRank, type Place } from "../world/districts";

/** A name as it's compared: lower case, without its accents, every apostrophe a plain one. */
export function foldName(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").replace(/[’‘`´]/g, "'").toLowerCase().trim();
}

/** How well `name` matches `q` (both folded): 0 the whole name, 1 its start, 2 a word's start, 3 anywhere; -1 not at all. */
function matchKind(name: string, q: string): number {
  if (name === q) return 0;
  if (name.startsWith(q)) return 1;
  const at = name.indexOf(q);
  if (at < 0) return -1;
  for (let i = at; i >= 0; i = name.indexOf(q, i + 1)) if (/[\s\-'(]/.test(name[i - 1] ?? " ")) return 2;
  return 3;
}

/** The places matching `query`, best first (how well, then towns before villages before the rest, then the nearest to `from`), at most `limit`. */
export function searchPlaces(places: Place[], query: string, from: { x: number; z: number }, limit = 8): Place[] {
  const q = foldName(query);
  if (!q) return [];
  const found: { p: Place; how: number; rank: number; d: number }[] = [];
  for (const p of places) {
    const how = matchKind(foldName(p.name), q);
    if (how >= 0) found.push({ p, how, rank: placeRank(p.kind), d: Math.hypot(p.x - from.x, p.z - from.z) });
  }
  found.sort((a, b) => a.how - b.how || a.rank - b.rank || a.d - b.d);
  return found.slice(0, limit).map((f) => f.p);
}
