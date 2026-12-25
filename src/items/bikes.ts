/**
 * Bicycles left about the towns: on the verge of ordinary streets, facing along them, spread out, the
 * same every game. Anyone may ride one (E), and they show on the map.
 */

type Road = { id?: string; kind: string; width: number; points: number[] };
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

/** Bicycles a km of ordinary street (90 over Ardudwy's 525 km, as when they were placed over the whole map). */
export const BIKES_PER_KM = 90 / 525;

/**
 * The bikes parked on each road, by the road itself (its id seeds where): a road's are the same whichever others are
 * held, so a sector come or gone moves none; about `perKm` a km of ordinary street, `APART` apart on a road. Each
 * keyed by its road and its place on it.
 */
export function bikesByRoad(roads: Road[], perKm: number, seed: number): (Bike & { road: string; key: string })[] {
  const out: (Bike & { road: string; key: string })[] = [];
  for (const r of roads) {
    if (!STREETS.has(r.kind)) continue;
    const id = r.id ?? `${r.points[0]},${r.points[1]}`;
    let h = seed >>> 0;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 2654435761) >>> 0;
    let s = h || 1;
    const rand = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    const segments: { ax: number; az: number; bx: number; bz: number; len: number }[] = [];
    let total = 0;
    for (let i = 0; i + 3 < r.points.length; i += 2) {
      const len = Math.hypot(r.points[i + 2] - r.points[i], r.points[i + 3] - r.points[i + 1]);
      if (len >= 4) segments.push({ ax: r.points[i], az: r.points[i + 1], bx: r.points[i + 2], bz: r.points[i + 3], len });
      total += len >= 4 ? len : 0;
    }
    if (!segments.length) continue;
    // how many: the expected number, rounded up or down by chance (so short streets have one now and then)
    const expected = (total / 1000) * perKm;
    const count = Math.floor(expected) + (rand() < expected - Math.floor(expected) ? 1 : 0);
    const mine: Bike[] = [];
    for (let tries = 0; mine.length < count && tries < count * 30; tries++) {
      // a point along the road, by length
      let d = rand() * total;
      let g = segments[0];
      for (const sg of segments) {
        g = sg;
        if (d <= sg.len) break;
        d -= sg.len;
      }
      const t = Math.min(1, d / g.len);
      const ux = (g.bx - g.ax) / g.len, uz = (g.bz - g.az) / g.len;
      const side = rand() < 0.5 ? 1 : -1;
      const off = Math.max(0.5, r.width / 2 - 0.5); // at the edge of the carriageway, on the tarmac
      const x = g.ax + (g.bx - g.ax) * t - uz * off * side;
      const z = g.az + (g.bz - g.az) * t + ux * off * side;
      if (mine.some((b) => Math.hypot(b.x - x, b.z - z) < APART)) continue;
      mine.push({ x, z, heading: Math.atan2(-ux, -uz) });
    }
    mine.forEach((b, k) => out.push({ ...b, road: id, key: `${id}#${k}` }));
  }
  return out;
}

/** A bicycle or motorbike left at speed: `slide` its velocity (m/s) and how fast it's spinning. */
export type LeftBike = { x: number; z: number; heading: number; mesh: { position: { set(x: number, y: number, z: number): unknown }; rotation: { set(x: number, y: number, z: number): unknown } }; slide?: { vx: number; vz: number; spin: number; down: number } };
const SCRAPE = 5.5; // m/s² it slows by on its side

/** It goes down on its side and slides on without you, turning as it goes, till it stops or meets something. */
export function slideBike(b: LeftBike, dt: number, ground: (x: number, z: number) => number, solid: (x: number, z: number) => { x: number; z: number }): void {
  const s = b.slide;
  if (!s) return;
  const v = Math.hypot(s.vx, s.vz), slow = Math.min(v, SCRAPE * dt);
  if (v > 1e-6) (s.vx -= (s.vx / v) * slow), (s.vz -= (s.vz / v) * slow);
  const x = b.x + s.vx * dt, z = b.z + s.vz * dt, c = solid(x, z);
  if (Math.hypot(c.x - x, c.z - z) > 1e-3) (s.vx *= -0.2), (s.vz *= -0.2);
  b.x = c.x;
  b.z = c.z;
  s.down = Math.min(1, s.down + 3.5 * dt);
  b.heading += s.spin * Math.min(1, v / 8) * dt;
  b.mesh.position.set(b.x, ground(b.x, b.z) + 0.2 * s.down, b.z);
  b.mesh.rotation.set(0, b.heading, 0.25 + 1.2 * s.down);
  if (v < 0.05 && s.down === 1) b.slide = undefined;
}
