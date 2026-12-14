/**
 * The Cambrian Line: one track along the coast, from OpenStreetMap, with its
 * stations. Trains run it end to end and back, getting up to line speed,
 * braking to stop at each station's platform, waiting, and going on.
 */

export const LINE_SPEED = 22; // m/s, about 50 mph along the coast
const ACCEL = 0.5; // m/s²
export const BRAKE = 0.7; // m/s²
export const DWELL = 20; // seconds stood at a station
const LAYOVER = 40; // seconds at the end of the line before turning back

export type Station = { name: string; x: number; z: number; along: number };
export type Railway = {
  /** The line as x, z pairs, and the distance along it to each point. */
  points: number[];
  at: number[];
  length: number;
  stations: Station[];
  platforms: number[][];
  crossings: [number, number][];
};

export function parseRailway(json: unknown): Railway {
  const o = json as { line?: unknown; stations?: unknown; platforms?: unknown; crossings?: unknown };
  if (!Array.isArray(o?.line) || o.line.length < 4 || !Array.isArray(o.stations)) throw new Error("railway: expected a line and stations");
  const points = o.line as number[];
  const at = [0];
  for (let i = 2; i < points.length; i += 2) at.push(at[at.length - 1] + Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]));
  const rail = { points, at, length: at[at.length - 1], stations: [] as Station[], platforms: (o.platforms as number[][]) ?? [], crossings: (o.crossings as [number, number][]) ?? [] };
  rail.stations = (o.stations as { name: string; x: number; z: number }[])
    .map((s) => ({ ...s, along: nearestAlong(rail, s.x, s.z) }))
    .sort((a, b) => a.along - b.along);
  return rail;
}

/** How far along the line the point nearest (x, z) is. */
function nearestAlong(r: { points: number[]; at: number[] }, x: number, z: number): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i + 3 < r.points.length; i += 2) {
    const ax = r.points[i], az = r.points[i + 1], bx = r.points[i + 2], bz = r.points[i + 3];
    const ex = bx - ax, ez = bz - az;
    const len2 = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len2));
    const d = Math.hypot(x - ax - ex * t, z - az - ez * t);
    if (d < bestD) {
      bestD = d;
      best = r.at[i / 2] + t * Math.sqrt(len2);
    }
  }
  return best;
}

/** The point `along` metres down the line, and which way the line runs there (0 north, positive turns left). */
export function trackAt(r: Railway, along: number): { x: number; z: number; heading: number } {
  const s = Math.max(0, Math.min(r.length, along));
  let i = 0;
  while (i < r.at.length - 2 && r.at[i + 1] < s) i++;
  const ax = r.points[i * 2], az = r.points[i * 2 + 1], bx = r.points[i * 2 + 2], bz = r.points[i * 2 + 3];
  const seg = r.at[i + 1] - r.at[i] || 1;
  const t = (s - r.at[i]) / seg;
  return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, heading: Math.atan2(-(bx - ax), -(bz - az)) };
}

export type Train = { along: number; dir: 1 | -1; speed: number; waiting: number; waited: number; at?: string };

export function newTrain(along: number, dir: 1 | -1): Train {
  return { along, dir, speed: 0, waiting: 0, waited: 0 };
}

/** Move a train on `dt` seconds; tells you when it pulls in to or out of a station. */
export function stepTrain(t: Train, r: Railway, dt: number): { arrived?: string; departed?: string } | undefined {
  if (t.waiting > 0) {
    t.waiting -= dt;
    t.waited += dt;
    if (t.waiting > 0) return undefined;
    const left = t.at;
    t.at = undefined;
    if ((t.dir === 1 && t.along >= r.length - 1) || (t.dir === -1 && t.along <= 1)) t.dir = t.dir === 1 ? -1 : 1;
    return left ? { departed: left } : undefined;
  }
  // the next place to stop: a station ahead, or the end of the line
  const ahead = r.stations.filter((s) => (s.along - t.along) * t.dir > 0.5);
  const next = t.dir === 1 ? ahead[0] : ahead[ahead.length - 1];
  const stopAt = next ? next.along : t.dir === 1 ? r.length : 0;
  const togo = Math.abs(stopAt - t.along);
  const canDo = Math.sqrt(2 * BRAKE * Math.max(0, togo - 0.5));
  const target = Math.min(LINE_SPEED, canDo);
  t.speed = target > t.speed ? Math.min(target, t.speed + ACCEL * dt) : Math.max(target, t.speed - BRAKE * 2 * dt);
  t.along += t.dir * Math.min(t.speed * dt, togo);
  if (Math.abs(stopAt - t.along) < 1 && t.speed < 1.5) {
    t.along = stopAt;
    t.speed = 0;
    t.waited = 0;
    if (next) {
      t.at = next.name;
      t.waiting = DWELL;
      return { arrived: next.name };
    }
    t.waiting = LAYOVER; // the end of the line
  }
  return undefined;
}

/**
 * The line cut down to the stations `keep` accepts (those in the built world), running `beyond` metres
 * past the first and last of them, so trains and timetables never set off into the unbuilt distance.
 */
export function trimRailway(r: Railway, keep: (x: number, z: number) => boolean, beyond = 300): Railway {
  const kept = r.stations.filter((s) => keep(s.x, s.z));
  if (kept.length < 2) return r;
  const from = Math.max(0, kept[0].along - beyond);
  const to = Math.min(r.length, kept[kept.length - 1].along + beyond);
  const points: number[] = [];
  const at = (a: number) => {
    const p = trackAt(r, a);
    points.push(p.x, p.z);
  };
  at(from);
  for (let i = 0; i < r.at.length; i++) if (r.at[i] > from && r.at[i] < to) points.push(r.points[i * 2], r.points[i * 2 + 1]);
  at(to);
  return parseRailway({
    line: points,
    stations: kept.map((s) => ({ name: s.name, x: s.x, z: s.z })),
    platforms: r.platforms,
    crossings: r.crossings,
  });
}
