/**
 * Where you are, by name: a named area you're inside (an estate, the castle,
 * the beach...), else the nearest town, village or hamlet within reach of
 * it, else "near" the nearest town or village. Where the region says so, a town splits by height into its parts
 * (Harlech's upper town on the hill and lower town on the flat). Names come from OpenStreetMap.
 */

import { around, boundsOf, spatialCells } from "./spatialCells";
import { region } from "../region/active";
import type { RegionLook } from "../region/api";
import { resolvedLook } from "../region/look";

export type Place = { name: string; kind: string; x: number; z: number };
export type Area = { name: string; kind: string; points: number[]; size: number };
export type Places = { places: Place[]; areas: Area[] };

const REACH: Record<string, number> = { city: 4000, town: 1300, village: 700, suburb: 500, neighbourhood: 350, quarter: 350, hamlet: 350, locality: 250 };
const TOWN_AREAS = new Set(["residential", "recreation_ground", "park"]); // named after where they are

export function parsePlaces(json: unknown): Places {
  const o = json as { places?: unknown; areas?: unknown };
  if (!Array.isArray(o?.places) || !Array.isArray(o?.areas)) throw new Error("places: expected places and areas arrays");
  const places = (o.places as Place[]).filter((p) => typeof p.name === "string" && Number.isFinite(p.x) && Number.isFinite(p.z));
  const areas = (o.areas as Area[])
    .filter((a) => typeof a.name === "string" && Array.isArray(a.points) && a.points.length >= 6)
    .map((a) => {
      let s = 0;
      const n = a.points.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        s += a.points[i * 2] * a.points[j * 2 + 1] - a.points[j * 2] * a.points[i * 2 + 1];
      }
      return { ...a, size: Math.abs(s) / 2 };
    })
    .sort((a, b) => a.size - b.size);
  return { places, areas };
}

function inside(pts: number[], x: number, z: number): boolean {
  let c = false;
  const n = pts.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[i * 2], zi = pts[i * 2 + 1], xj = pts[j * 2], zj = pts[j * 2 + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/** The kinds of place that are where you are (the land's own names, a river or a peak, are on the map, not this). */
const SETTLEMENTS = new Set(["city", "town", "village", "suburb", "neighbourhood", "quarter", "hamlet", "locality", "aerodrome", "farm", "isolated_dwelling"]);
/** Within this (metres) of a landmark, you're at it (the Clock Tower). */
const LANDMARK_REACH = 60;

const localPlaces = spatialCells<Place>(1024, (p) => around(p.x, p.z, REACH[p.kind] ?? 250));
const localAreas = spatialCells<Area>(1024, (a) => boundsOf(a.points));

function settlement(places: Place[], x: number, z: number): Place | undefined {
  let best: Place | undefined;
  let bestRatio = 1;
  for (const p of places) {
    if (!SETTLEMENTS.has(p.kind)) continue;
    const r = Math.hypot(p.x - x, p.z - z) / (REACH[p.kind] ?? 250);
    if (r < bestRatio) {
      bestRatio = r;
      best = p;
    }
  }
  return best;
}

/**
 * How a place's name ranks on the maps: 0 a town, 1 a village or the airfield (named at every zoom), 2 the rest
 * (named closer in). The bigger win any argument over space. (ports/core/src/app.cpp drawPlaceNames: the same.)
 */
export function placeRank(kind: string): number {
  if (kind === "town" || kind === "city") return 0;
  if (kind === "village" || kind === "aerodrome") return 1;
  // the land's own names (the pipeline's places.py: its peaks, lakes and the rest) beside the hamlets...
  if (kind === "hamlet" || kind === "peak" || kind === "water" || kind === "island" || kind === "bay") return 2;
  // ...and the farms, closest in
  if (kind === "farm" || kind === "isolated_dwelling") return 4;
  return 3; // (localities, rivers, woods, valleys, passes, capes, islets)
}

/** How far across the map may be (metres) with a place of this rank still named on it. */
export function placeReach(rank: number): number {
  return rank <= 1 ? Infinity : rank === 2 ? 8000 : rank === 3 ? 4000 : 1500;
}

/** How a place's name is written on the map: its colour, in italic or not, and a mark before it (a peak's). */
export function placeStyle(kind: string): { colour: string; italic: boolean; mark: string } {
  if (kind === "town" || kind === "city") return { colour: "#fff4c8", italic: false, mark: "" };
  if (kind === "village" || kind === "aerodrome") return { colour: "#f2f2f2", italic: false, mark: "" };
  if (kind === "peak") return { colour: "#f0d9a8", italic: true, mark: "▲ " };
  if (kind === "water" || kind === "river" || kind === "bay") return { colour: "#a8d4ff", italic: true, mark: "" };
  if (kind === "wood") return { colour: "#bfe3a4", italic: true, mark: "" };
  return { colour: "#f2f2f2", italic: true, mark: "" };
}

/** The name of where (x, z) is, standing on ground `y` metres above sea level; a town split by height as `split` says
 * (the region's, unless given; null: not split). */
export function districtAt(data: Places, x: number, z: number, y: number, split: RegionLook["districts"] | null = resolvedLook(region()).districts ?? null): string {
  // at a landmark: it (the Clock Tower), whatever else you're in
  const places = localPlaces(data.places, x, z);
  let mark: Place | undefined;
  let markD = LANDMARK_REACH;
  for (const p of places) {
    if (p.kind !== "landmark") continue;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d <= markD) {
      markD = d;
      mark = p;
    }
  }
  if (mark) return mark.name;
  const near = settlement(places, x, z);
  const area = localAreas(data.areas, x, z).find((a) => inside(a.points, x, z));
  if (area) return TOWN_AREAS.has(area.kind) && near ? `${area.name}, ${near.name}` : area.name;
  if (!near) {
    // out in the country: near the nearest town, village or hamlet (or, with none at all, the open country)
    let closest: Place | undefined;
    let d = Infinity;
    for (const p of data.places) {
      if (p.kind !== "city" && p.kind !== "town" && p.kind !== "village" && p.kind !== "hamlet") continue;
      const e = Math.hypot(p.x - x, p.z - z);
      if (e < d) {
        d = e;
        closest = p;
      }
    }
    return closest ? `Near ${closest.name}` : "Open country";
  }
  if (near.kind === "town" && split && (!split.town || split.town === near.name)) return `${near.name} · ${y >= split.splitAbove ? split.upper : split.lower}`;
  return near.name;
}
