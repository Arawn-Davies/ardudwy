import type { Road } from "./roads";
import { cellKey } from "./barriers";
import { batches, finish } from "../shared/slices";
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

export const publicLand = (world: Parameters<typeof publicLandJob>[0]) => finish(publicLandJob(world));

/** publicLand a few roads at a time (slices.ts). */
export function* publicLandJob(world: { roads: Road[]; water: { id: number; points: number[] }[]; airfield?: Airfield }) {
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
  // (the strips and aprons near a place alone, by the squares their own bounds are in: one box round every airfield
  // ruled nothing out once the map had three regions', and every road point tried against every runway was 15 seconds)
  const box = (points: number[], pad: number) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i + 1 < points.length; i += 2) {
      x0 = Math.min(x0, points[i] - pad);
      x1 = Math.max(x1, points[i] + pad);
      z0 = Math.min(z0, points[i + 1] - pad);
      z1 = Math.max(z1, points[i + 1] + pad);
    }
    return { points, pad, x0, z0, x1, z1 };
  };
  type Laid = ReturnType<typeof box> & { apron: boolean };
  const laid: Laid[] = [
    ...(world.airfield?.aprons ?? []).map((a) => ({ ...box(a, 0), apron: true })),
    ...airLines.map((l) => ({ ...box(l.points, l.width / 2 + 10), apron: false })),
  ];
  const SQUARE = 512; // metres
  const squares = new Map<number, Laid[]>();
  for (const l of laid)
    for (let i = Math.floor(l.x0 / SQUARE); i <= Math.floor(l.x1 / SQUARE); i++)
      for (let j = Math.floor(l.z0 / SQUARE); j <= Math.floor(l.z1 / SQUARE); j++) {
        const key = cellKey(i, j), list = squares.get(key);
        if (list) list.push(l);
        else squares.set(key, [l]);
      }
  const inAirside = (x: number, z: number) =>
    (squares.get(cellKey(Math.floor(x / SQUARE), Math.floor(z / SQUARE))) ?? []).some(
      (l) => x >= l.x0 && x <= l.x1 && z >= l.z0 && z <= l.z1 && (l.apron ? inPoly(l.points, x, z) : nearLine(l.points, x, z, l.pad)),
    );
  const publicRoads: Road[] = [];
  yield* batches(world.roads, 100, (some) => {
    for (const r of roadsOutside(some, (x, z) => inReservoir(x, z) || inAirside(x, z))) publicRoads.push(r);
  });
  return { inReservoir, inAirside, publicRoads };
}
