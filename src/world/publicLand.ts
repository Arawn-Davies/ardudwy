import type { Road } from "./roads";
import { roadsOutside, zoneTest } from "./reservoir";
import type { Airfield } from "./world";
import { region } from "../region/active";

/** The region's private water (an OpenStreetMap way): no one else goes on its land. None if it has none
 * (Task 6 of the regions toolkit makes these the region's hooks: src/region/zones.ts). */
export const RESERVOIR_WATER = region().privateZones?.[0]?.water;

/** Even-odd: is (x, z) inside the closed outline `pts` (x, z pairs)? */
export function inPoly(pts: number[], x: number, z: number): boolean {
  let c = false;
  const n = pts.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[i * 2], zi = pts[i * 2 + 1], xj = pts[j * 2], zj = pts[j * 2 + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/**
 * Where walkers and traffic may go: not the reservoir's private land, nor Llanbedr airfield's airside
 * (its runways, taxiways, aprons and a margin). The web game and the native ports both use this, so
 * everyone keeps to the same roads.
 */
/** The public roads: the reservoir zone keeps clear of them, and walkers and traffic keep to them. */
export const PUBLIC_WAYS = ["trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "service"];

export function publicLand(world: { roads: Road[]; water: { id: number; points: number[] }[]; airfield?: Airfield }) {
  const reservoirWater = world.water.find((w) => w.id === RESERVOIR_WATER);
  const publicWays = world.roads.filter((r) => PUBLIC_WAYS.includes(r.kind));
  const inReservoir = reservoirWater ? zoneTest(reservoirWater.points, publicWays, 6) : () => false;
  const airLines = world.airfield ? [...world.airfield.runways, ...world.airfield.taxiways] : [];
  const nearLine = (p: number[], x: number, z: number, reach: number) => {
    for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1];
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 1]) * dz) / l2));
      if (Math.hypot(p[i] + dx * t - x, p[i + 1] + dz * t - z) < reach) return true;
    }
    return false;
  };
  // (the airfield's bounds first, with the reach round its runways: every road point tested against every runway's
  // pieces was a fifth of a second a sector change; the answer's the same)
  let ax0 = Infinity, az0 = Infinity, ax1 = -Infinity, az1 = -Infinity;
  if (world.airfield) {
    const pad = Math.max(0, ...airLines.map((l) => l.width / 2 + 10));
    for (const p of [...world.airfield.aprons, ...airLines.map((l) => l.points)])
      for (let i = 0; i + 1 < p.length; i += 2) (ax0 = Math.min(ax0, p[i] - pad)), (ax1 = Math.max(ax1, p[i] + pad)), (az0 = Math.min(az0, p[i + 1] - pad)), (az1 = Math.max(az1, p[i + 1] + pad));
  }
  const inAirside = (x: number, z: number) =>
    !!world.airfield && x >= ax0 && x <= ax1 && z >= az0 && z <= az1 &&
    (world.airfield.aprons.some((a) => inPoly(a, x, z)) || airLines.some((l) => nearLine(l.points, x, z, l.width / 2 + 10)));
  const publicRoads = roadsOutside(world.roads, (x, z) => inReservoir(x, z) || inAirside(x, z));
  return { inReservoir, inAirside, publicRoads };
}
