import { batches, finish, type Job } from "../shared/slices";
import type { Road } from "../world/roads";

/**
 * Traffic: cars driving the roads on the left, at about the limit for the
 * road, keeping their distance, stopping for anyone in the way and turning
 * at random at junctions. How many are about follows the time of day.
 */

const DRIVABLE = new Set(["trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "living_street", "service"]);
const LIMIT: Record<string, number> = {
  trunk: 22, // about 50 mph on the A487 by Porthmadog
  primary: 20, // about 45 mph on the A496 out of town
  secondary: 15,
  tertiary: 13.4,
  residential: 11, // 25 mph in town
  unclassified: 11,
  living_street: 6,
  service: 6,
};
const ACCEL = 2.5; // m/s²
const BRAKE = 7; // m/s²
const GAP = 6; // metres kept behind whatever is ahead
const LOOK = 45; // metres ahead a driver watches
const LANE_HALF = 1.6; // metres either side of the lane's middle that count as in the way

export type DriveGraph = {
  count: number;
  find(x: number, z: number): number | undefined;
  neighbours(n: number): number[];
  x(n: number): number;
  z(n: number): number;
  /** The road between two neighbouring points: its kind and width. */
  edge(a: number, b: number): { kind: string; width: number };
};

export const buildDriveGraph = (roads: Road[]): DriveGraph => finish(driveGraphJob(roads));
/** buildDriveGraph a few roads at a time (slices.ts). */
export function* driveGraphJob(roads: Road[]): Job<DriveGraph> {
  const xs: number[] = [];
  const zs: number[] = [];
  const ids = new Map<string, number>();
  const adj: number[][] = [];
  const edges = new Map<string, { kind: string; width: number }>();
  const node = (x: number, z: number) => {
    const key = `${x},${z}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = xs.length;
      ids.set(key, id);
      xs.push(x);
      zs.push(z);
      adj.push([]);
    }
    return id;
  };
  const key = (a: number, b: number) => `${Math.min(a, b)}_${Math.max(a, b)}`;
  const add = (road: Road) => {
    if (!DRIVABLE.has(road.kind)) return;
    let prev: number | undefined;
    for (let i = 0; i < road.points.length; i += 2) {
      const here = node(road.points[i], road.points[i + 1]);
      if (prev !== undefined && prev !== here) {
        if (!adj[prev].includes(here)) adj[prev].push(here);
        if (!adj[here].includes(prev)) adj[here].push(prev);
        edges.set(key(prev, here), { kind: road.kind, width: road.width });
      }
      prev = here;
    }
  };
  yield* batches(roads, 6, (some) => some.forEach(add));
  return {
    count: xs.length,
    find: (x, z) => ids.get(`${x},${z}`),
    neighbours: (n) => adj[n],
    x: (n) => xs[n],
    z: (n) => zs[n],
    edge: (a, b) => edges.get(key(a, b)) ?? { kind: "service", width: 4 },
  };
}

/** How busy the roads are at `minutes` past midnight, 0 to 1: rush hours busiest, small hours nearly empty. */
export function densityAt(minutes: number): number {
  const h = (((minutes / 60) % 24) + 24) % 24;
  const curve: [number, number][] = [
    [0, 0.1], [5, 0.06], [7, 0.6], [8, 1], [9.5, 1], [10.5, 0.7], [16, 0.7], [17, 1], [18.5, 1], [20, 0.45], [22, 0.25], [24, 0.1],
  ]; // fmt: skip
  for (let i = 1; i < curve.length; i++) {
    const [h0, d0] = curve[i - 1];
    const [h1, d1] = curve[i];
    if (h <= h1) return d0 + ((d1 - d0) * (h - h0)) / (h1 - h0);
  }
  return 0.1;
}

/** Metres left of the road's middle a car drives on a road `width` wide. */
export function laneOffset(width: number): number {
  return Math.min(width / 4, 2.2);
}

export type Vehicle = {
  from: number;
  to: number;
  /** Metres along from `from` towards `to`. */
  along: number;
  speed: number;
  colour: number;
  /** A hatchback or an SUV (set by the game; a hatchback if not). */
  kind?: import("../player/carKinds").CarKind;
  /** Seconds left standing still (parked or broken down); 0 when driving. */
  parked: number;
  /** The height it was drawn at last (for the floor at its own height: a bridge's deck over a lane). */
  y?: number;
  /** Shoved off its lane (rammed by an indestructible car): metres east and south of where it should be. */
  off?: { x: number; z: number };
};

/** Metres: a car in the traffic, seen as a circle (you and your car are pushed clear of it). */
export const TRAFFIC_RADIUS = 1.6; // (a 4.3 m family car: 1.3 was the 3.3 m one's)
/** Metres a second (about 30 mph): rammed faster than this by an indestructible car, a car is wrecked. */
export const RAM_FAST = 13.4;
/** Seconds a shoved car stands where it was shoved before it drives on. */
const SHOVED = 6;

const COLOURS = [0x1f3a5f, 0x8a1c1c, 0xc0c4c8, 0x1a1a1a, 0xf2f2f2, 0x2e4a2e, 0x6a6e72, 0x0f4c81, 0x7a5a2a, 0xa83232, 0x3a3f8a, 0xd8d2c0];

export function spawnVehicle(g: DriveGraph, from: number, to: number, rand: () => number): Vehicle {
  const limit = LIMIT[g.edge(from, to).kind] ?? 11;
  return { from, to, along: 0, speed: limit * 0.8, colour: COLOURS[Math.floor(rand() * COLOURS.length)], parked: 0 };
}

const length = (g: DriveGraph, a: number, b: number) => Math.hypot(g.x(b) - g.x(a), g.z(b) - g.z(a));

/** Where a car is, on the left of its road, and which way it faces (0 north, positive turns left). */
export function vehiclePose(v: Vehicle, g: DriveGraph): { x: number; z: number; heading: number } {
  const len = length(g, v.from, v.to) || 1;
  const dx = (g.x(v.to) - g.x(v.from)) / len;
  const dz = (g.z(v.to) - g.z(v.from)) / len;
  const t = Math.min(v.along, len);
  const off = laneOffset(g.edge(v.from, v.to).width);
  return {
    x: g.x(v.from) + dx * t + dz * off + (v.off?.x ?? 0),
    z: g.z(v.from) + dz * t - dx * off + (v.off?.z ?? 0),
    heading: Math.atan2(-dx, -dz),
  };
}

/**
 * An indestructible car (God Mode) at (x, z), `radius` round, going `speed`, against the traffic: a car it
 * touches going slowly is shoved clear of it and stands there a while; one it hits at RAM_FAST or more is
 * wrecked, returned (by index, highest first) for the game to blow up and take off the road. Either way the
 * indestructible car carries on as if nothing were there.
 */
export function ramTraffic(vs: Vehicle[], g: DriveGraph, car: { x: number; z: number; speed: number }, radius: number): number[] {
  const wrecked: number[] = [];
  const need = radius + TRAFFIC_RADIUS;
  vs.forEach((v, i) => {
    const p = vehiclePose(v, g);
    const dx = p.x - car.x, dz = p.z - car.z;
    const d = Math.hypot(dx, dz);
    if (d >= need) return;
    if (Math.abs(car.speed) >= RAM_FAST) {
      wrecked.push(i);
      return;
    }
    // straight out from you (or sideways, dead on top), to just clear
    const ux = d > 1e-6 ? dx / d : 1, uz = d > 1e-6 ? dz / d : 0;
    v.off = { x: (v.off?.x ?? 0) + ux * (need - d), z: (v.off?.z ?? 0) + uz * (need - d) };
    v.parked = Math.max(v.parked, SHOVED);
    v.speed = 0;
  });
  return wrecked.reverse();
}

/** Move every car on by `dt` seconds; `obstacles` are people (and anything else) they must not hit. */
export function stepTraffic(vs: Vehicle[], g: DriveGraph, dt: number, rand: () => number, obstacles: { x: number; z: number }[]): void {
  const poses = vs.map((v) => vehiclePose(v, g));
  vs.forEach((v, i) => {
    if (v.parked > 0) {
      v.parked -= dt;
      v.speed = 0;
      return;
    }
    // shoved off its lane, and driving on: back into it, gently
    if (v.off) {
      const d = Math.hypot(v.off.x, v.off.z), back = Math.min(d, 1.5 * dt);
      v.off = d - back < 0.01 ? undefined : { x: v.off.x * (1 - back / d), z: v.off.z * (1 - back / d) };
    }
    const me = poses[i];
    const fx = -Math.sin(me.heading);
    const fz = -Math.cos(me.heading);
    // the nearest thing ahead in this lane: another car, or someone in the road
    let gap = Infinity;
    const consider = (x: number, z: number, extra: number) => {
      const ax = x - me.x;
      const az = z - me.z;
      if (ax * ax + az * az > LOOK * LOOK + LANE_HALF * LANE_HALF) return;
      const ahead = ax * fx + az * fz;
      const across = Math.abs(-ax * fz + az * fx);
      if (ahead > 0.5 && ahead < LOOK && across < LANE_HALF) gap = Math.min(gap, ahead - extra);
    };
    poses.forEach((p, j) => {
      if (j === i || Math.abs(p.x - me.x) > LOOK + LANE_HALF || Math.abs(p.z - me.z) > LOOK + LANE_HALF) return;
      // only cars going our way, or stopped, hold us up (oncoming ones are in the other lane anyway)
      if (Math.cos(p.heading - me.heading) > 0.3 || vs[j].speed < 0.5) consider(p.x, p.z, 4);
    });
    for (const o of obstacles) consider(o.x, o.z, 1);
    const limit = LIMIT[g.edge(v.from, v.to).kind] ?? 11;
    // no faster than a speed they could stop from, comfortably, before the gap closes
    const target = gap === Infinity ? limit : Math.min(limit, Math.sqrt(2 * BRAKE * 0.6 * Math.max(0, gap - GAP)));
    v.speed = target > v.speed ? Math.min(target, v.speed + ACCEL * dt) : Math.max(target, v.speed - BRAKE * dt);
    v.along += v.speed * dt;
    // on to the next road at the end of this one: any way but back, unless it's a dead end
    let len = length(g, v.from, v.to);
    while (v.along >= len && len > 0) {
      v.along -= len;
      const options = g.neighbours(v.to).filter((n) => n !== v.from);
      const next = options.length ? options[Math.floor(rand() * options.length)] : v.from;
      v.from = v.to;
      v.to = next;
      len = length(g, v.from, v.to);
    }
  });
}
