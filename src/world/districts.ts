/**
 * Where you are, by name: a named area you're inside (an estate, the castle,
 * the beach...), else the nearest town, village or hamlet within reach of
 * it, else "near" the nearest town or village. Harlech splits into its upper town
 * on the hill and its lower town on the flat. Names come from OpenStreetMap.
 */

export type Place = { name: string; kind: string; x: number; z: number };
export type Area = { name: string; kind: string; points: number[]; size: number };
export type Places = { places: Place[]; areas: Area[] };

const REACH: Record<string, number> = { town: 1300, village: 700, suburb: 500, neighbourhood: 350, quarter: 350, hamlet: 350, locality: 250 };
const UPPER_TOWN = 35; // metres above sea level: Harlech's upper town is on the hill, the lower on the flat by the station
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

function settlement(data: Places, x: number, z: number): Place | undefined {
  let best: Place | undefined;
  let bestRatio = 1;
  for (const p of data.places) {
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
  return kind === "town" ? 0 : kind === "village" || kind === "aerodrome" ? 1 : 2;
}

/** The name of where (x, z) is, standing on ground `y` metres above sea level. */
export function districtAt(data: Places, x: number, z: number, y: number): string {
  const near = settlement(data, x, z);
  const area = data.areas.find((a) => inside(a.points, x, z));
  if (area) return TOWN_AREAS.has(area.kind) && near ? `${area.name}, ${near.name}` : area.name;
  if (!near) {
    // out in the country: near the nearest town, village or hamlet (or, with none at all, the open country)
    let closest: Place | undefined;
    let d = Infinity;
    for (const p of data.places) {
      if (p.kind !== "town" && p.kind !== "village" && p.kind !== "hamlet") continue;
      const e = Math.hypot(p.x - x, p.z - z);
      if (e < d) {
        d = e;
        closest = p;
      }
    }
    return closest ? `Near ${closest.name}` : "Open country";
  }
  if (near.kind === "town") return `${near.name} · ${y >= UPPER_TOWN ? "Upper Town" : "Lower Town"}`;
  return near.name;
}
