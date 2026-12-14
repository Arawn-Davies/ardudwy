/**
 * Bicycles left about the towns: on the verge of ordinary streets, facing along them, spread out, the
 * same every game. Anyone may ride one (E), and they show on the map.
 */

type Road = { kind: string; width: number; points: number[] };
export type Bike = { x: number; z: number; heading: number };

/** Of the car's pull (2.6 m/s²): gets going uphill and on grass; the top speed holds it back. */
export const BIKE_POWER = 0.5;
/** m/s, about 22 mph: a bicycle's legs. */
export const BIKE_TOP = 10;
/** Metres within which you can get on a parked bike. */
export const BIKE_REACH = 2.5;
/** A parked bike's paint, by where it stands. */
/** The paints a bike may have. */
export const BIKE_COLOURS = [0x2a6fb0, 0xb02a2a, 0x2a8a3a, 0x222222, 0xd8b020];
export const bikeColourFor = (b: { x: number; z: number }) => BIKE_COLOURS[Math.floor(Math.abs(b.x * 7 + b.z)) % 5];

const STREETS = new Set(["residential", "unclassified", "living_street", "service"]);
const APART = 40; // metres between bicycles at least

export function placeBikes(roads: Road[], count: number, seed: number): Bike[] {
  let s = seed >>> 0 || 1;
  const rand = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  // every segment of an ordinary street, in a fixed order
  const segments: { ax: number; az: number; bx: number; bz: number; w: number }[] = [];
  for (const r of roads) {
    if (!STREETS.has(r.kind)) continue;
    for (let i = 0; i + 3 < r.points.length; i += 2) segments.push({ ax: r.points[i], az: r.points[i + 1], bx: r.points[i + 2], bz: r.points[i + 3], w: r.width });
  }
  const out: Bike[] = [];
  for (let tries = 0; out.length < count && tries < count * 30 && segments.length; tries++) {
    const g = segments[Math.floor(rand() * segments.length)];
    const len = Math.hypot(g.bx - g.ax, g.bz - g.az);
    if (len < 4) continue;
    const t = rand();
    const ux = (g.bx - g.ax) / len, uz = (g.bz - g.az) / len;
    const side = rand() < 0.5 ? 1 : -1;
    const off = Math.max(0.5, g.w / 2 - 0.5); // at the edge of the carriageway, on the tarmac
    const x = g.ax + (g.bx - g.ax) * t - uz * off * side;
    const z = g.az + (g.bz - g.az) * t + ux * off * side;
    if (out.some((b) => Math.hypot(b.x - x, b.z - z) < APART)) continue;
    out.push({ x, z, heading: Math.atan2(-ux, -uz) });
  }
  return out;
}
