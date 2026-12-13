/**
 * Where to park a car you've called for: on the nearest drivable road, beside you and then further along it
 * either way, facing along it, so a road lined with walls still has room.
 */

type Road = { kind: string; points: number[] };
export type Spot = { x: number; z: number; heading: number };

const DRIVABLE = new Set(["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "service", "track"]);
const REACH = 25; // metres from you a road may be
const STEPS = [0, 6, -6, 12, -12, 18, -18, 24, -24];
const CLEAR_OF_YOU = 3; // metres: the car never lands on you

export function roadSpots(roads: Road[], x: number, z: number, reach = REACH): Spot[] {
  let best: { ax: number; az: number; ux: number; uz: number; len: number; t: number; d: number } | undefined;
  for (const r of roads) {
    if (!DRIVABLE.has(r.kind)) continue;
    const p = r.points;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], az = p[i + 1];
      const dx = p[i + 2] - ax, dz = p[i + 3] - az;
      const len = Math.hypot(dx, dz);
      if (len < 0.5) continue;
      const ux = dx / len, uz = dz / len;
      const t = Math.min(len, Math.max(0, (x - ax) * ux + (z - az) * uz));
      const d = Math.hypot(ax + ux * t - x, az + uz * t - z);
      if (d <= reach && (!best || d < best.d)) best = { ax, az, ux, uz, len, t, d };
    }
  }
  if (!best) return [];
  const b = best;
  // heading 0 faces -z; positive turns left (towards -x)
  const heading = Math.atan2(-b.ux, -b.uz);
  const seen = new Set<number>();
  const spots: Spot[] = [];
  for (const s of STEPS) {
    const t = Math.min(b.len, Math.max(0, b.t + s));
    if (seen.has(Math.round(t * 10))) continue;
    seen.add(Math.round(t * 10));
    spots.push({ x: b.ax + b.ux * t, z: b.az + b.uz * t, heading });
  }
  return spots.filter((p) => Math.hypot(p.x - x, p.z - z) >= CLEAR_OF_YOU).sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z));
}
