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
/** A run of track: x, z pairs, the distance along it to each point, and its length. */
export type Track = { points: number[]; at: number[]; length: number };
/**
 * A passing loop's other road (Harlech's, Porthmadog's): its own track, from the junction `from` metres along
 * the line to the one at `to` (its points run that way), and which side of the line it's on: `left` is 1 when
 * it's on the left of a train running with the line (dir 1). Trains keep left, as on the real line.
 */
export type Loop = Track & { from: number; to: number; ref: string; left: 1 | -1 };
export type Railway = Track & {
  stations: Station[];
  /** Each platform's centre line (mapped as an outline, the line down its middle). */
  platforms: number[][];
  /** Each platform's width, metres. */
  platformWidths: number[];
  crossings: [number, number][];
  /** The passing loops' other roads, in order along the line. */
  loops: Loop[];
  /** Sidings: track laid, but no train runs on them. */
  sidings: Track[];
};

/** A run of track from its points. */
export function trackOf(points: number[]): Track {
  const at = [0];
  for (let i = 2; i < points.length; i += 2) at.push(at[at.length - 1] + Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]));
  return { points, at, length: at[at.length - 1] };
}

/** The nearest distance from (x, z) to a run of track's points. */
function distanceTo(points: number[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 3 < points.length; i += 2) {
    const ax = points[i], az = points[i + 1], ex = points[i + 2] - ax, ez = points[i + 3] - az;
    const len2 = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len2));
    best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t));
  }
  return best;
}

/** A loop's other road, read against the line: its junctions' distances along it, and its side. */
function readLoop(main: Track, points: number[], ref: string): Loop {
  const n = points.length;
  let pts = points;
  let from = nearestAlong(main, pts[0], pts[1]);
  let to = nearestAlong(main, pts[n - 2], pts[n - 1]);
  if (from > to) {
    // (drawn the other way: turned round to run with the line)
    const back: number[] = [];
    for (let i = n - 2; i >= 0; i -= 2) back.push(pts[i], pts[i + 1]);
    pts = back;
    [from, to] = [to, from];
  }
  const track = trackOf(pts);
  const m = trackAt(main, (from + to) / 2), mid = trackAt(track, track.length / 2);
  // left of a train running with the line (its forward (fx, fz) = (-sin h, -cos h)): (fz, -fx) = (-cos h, sin h)
  const side = (mid.x - m.x) * -Math.cos(m.heading) + (mid.z - m.z) * Math.sin(m.heading);
  return { ...track, from, to, ref, left: side >= 0 ? 1 : -1 };
}

export function parseRailway(json: unknown): Railway {
  const o = json as { line?: unknown; stations?: unknown; platforms?: unknown; crossings?: unknown };
  if (!Array.isArray(o?.line) || o.line.length < 4 || !Array.isArray(o.stations)) throw new Error("railway: expected a line and stations");
  const points = o.line as number[];
  const at = [0];
  for (let i = 2; i < points.length; i += 2) at.push(at[at.length - 1] + Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]));
  // (a railway already shaped, re-parsed when trimmed, brings its widths: its lines are kept as they are)
  const given = (o as { platformWidths?: number[] }).platformWidths;
  const shaped = ((o.platforms as number[][]) ?? []).map((pl, k) => (given?.[k] !== undefined ? { points: pl, width: given[k] } : platformShape(pl)));
  const main = { points, at, length: at[at.length - 1] };
  const loops = ((o as { loops?: { points: number[]; ref?: string }[] }).loops ?? [])
    .filter((l) => l.points?.length >= 4)
    .map((l) => readLoop(main, l.points, l.ref ?? ""))
    .sort((a, b) => a.from - b.from);
  const sidings = ((o as { sidings?: number[][] }).sidings ?? []).filter((sd) => sd.length >= 4).map(trackOf);
  // each platform cleared from the road it serves: the line's, or a loop's (whichever its middle is nearer)
  const roads = [points, ...loops.map((l) => l.points)];
  const served = (pl: number[]) => {
    const k = pl.length / 2 - (pl.length / 2) % 2, cx = pl[k] ?? pl[0], cz = pl[k + 1] ?? pl[1];
    return roads.reduce((best, r) => (distanceTo(r, cx, cz) < distanceTo(best, cx, cz) ? r : best), roads[0]);
  };
  const platforms = shaped.map((p) => clearOfTrack(p.points, served(p.points), p.width));
  const platformWidths = shaped.map((p) => p.width);
  const rail = { ...main, stations: [] as Station[], platforms, platformWidths, crossings: (o.crossings as [number, number][]) ?? [], loops, sidings };
  rail.stations = (o.stations as { name: string; x: number; z: number }[])
    .map((s) => ({ ...s, along: nearestAlong(rail, s.x, s.z) }))
    .sort((a, b) => a.along - b.along);
  return rail;
}

/** A platform mapped as a line is drawn and stood on this wide (one mapped as an outline, as wide as it is). */
export const PLATFORM_WIDTH = 2.4;

/**
 * A platform as a centre line and a width. Most are mapped as outlines (closed areas): their line runs
 * down the middle, along their length, and their width is the outline's (they were drawn as a 2.4 m slab
 * round the outline's edge, hollow, the edge on the track side over the rail). A line is kept as it is.
 */
export function platformShape(pl: number[]): { points: number[]; width: number } {
  const n = pl.length / 2;
  const closed = n >= 4 && Math.hypot(pl[0] - pl[pl.length - 2], pl[1] - pl[pl.length - 1]) < 0.5;
  if (!closed) return { points: pl, width: PLATFORM_WIDTH };
  // its long way: the main axis of its points
  let mx = 0, mz = 0;
  for (let i = 0; i < pl.length; i += 2) (mx += pl[i]), (mz += pl[i + 1]);
  mx /= n;
  mz /= n;
  let sxx = 0, szz = 0, sxz = 0;
  for (let i = 0; i < pl.length; i += 2) {
    const dx = pl[i] - mx, dz = pl[i + 1] - mz;
    sxx += dx * dx;
    szz += dz * dz;
    sxz += dx * dz;
  }
  const angle = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  const ax = Math.cos(angle), az = Math.sin(angle); // along
  const cx = -az, cz = ax; // across
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < pl.length; i += 2) {
    const s = (pl[i] - mx) * ax + (pl[i + 1] - mz) * az;
    lo = Math.min(lo, s);
    hi = Math.max(hi, s);
  }
  // across it every 2 m along: where the outline is, either side; the middle of that, and how wide
  const points: number[] = [];
  const widths: number[] = [];
  const steps = Math.max(1, Math.ceil((hi - lo) / 2));
  for (let k = 0; k <= steps; k++) {
    const s = lo + 0.3 + ((hi - lo - 0.6) * k) / steps; // (just inside each end, where there's a section)
    let a = Infinity, b = -Infinity;
    for (let i = 0; i + 3 < pl.length; i += 2) {
      const s0 = (pl[i] - mx) * ax + (pl[i + 1] - mz) * az, s1 = (pl[i + 2] - mx) * ax + (pl[i + 3] - mz) * az;
      if ((s0 - s) * (s1 - s) > 0 || s0 === s1) continue;
      const t = (s - s0) / (s1 - s0);
      const c = ((pl[i] - mx) * cx + (pl[i + 1] - mz) * cz) * (1 - t) + ((pl[i + 2] - mx) * cx + (pl[i + 3] - mz) * cz) * t;
      a = Math.min(a, c);
      b = Math.max(b, c);
    }
    if (!(b > a)) continue;
    const mid = (a + b) / 2;
    points.push(mx + ax * s + cx * mid, mz + az * s + cz * mid);
    widths.push(b - a);
  }
  if (points.length < 4) return { points: pl, width: PLATFORM_WIDTH };
  widths.sort((p, q) => p - q);
  return { points, width: Math.min(8, Math.max(1.5, widths[Math.floor(widths.length / 2)])) };
}
/** Half the train's width (its body is 2.8 m) and a hand's breadth: a platform's edge is no nearer the track's centre. */
const PLATFORM_EDGE = 1.45;

/**
 * A platform's centre line, moved off the track where OpenStreetMap has it too close: every point at least
 * PLATFORM_EDGE + half its width from the line, on the side the platform is on (mapped as the edge, or a
 * little out, many came over the near rail).
 */
export function clearOfTrack(platform: number[], line: number[], width = PLATFORM_WIDTH): number[] {
  const want = PLATFORM_EDGE + width / 2;
  // (one answer made, at the end: a new one at every nearer stretch, for every platform against the whole railway, was
  // 4 GB thrown away as the game loaded, and a phone's browser closed it)
  const nearest = (x: number, z: number) => {
    let bestD = Infinity, bx = 0, bz = 0, bnx = 0, bnz = 0, side = 0;
    let least = Infinity; // (squared, a hair over: what can't be nearer goes no further)
    for (let i = 0; i + 3 < line.length; i += 2) {
      const ax = line[i], az = line[i + 1], dx = line[i + 2] - ax, dz = line[i + 3] - az;
      const len2 = dx * dx + dz * dz;
      if (len2 < 1e-9) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
      const qx = ax + t * dx, qz = az + t * dz;
      const ex = x - qx, ez = z - qz;
      if (ex * ex + ez * ez > least) continue;
      const d = Math.hypot(ex, ez);
      if (d < bestD) {
        const len = Math.sqrt(len2);
        const nx = -dz / len, nz = dx / len; // (the line's left-hand normal)
        least = d * d * (1 + 1e-9);
        bestD = d;
        bx = qx;
        bz = qz;
        bnx = nx;
        bnz = nz;
        side = ex * nx + ez * nz;
      }
    }
    return { d: bestD, qx: bx, qz: bz, nx: bnx, nz: bnz, side };
  };
  // which side of the line the platform is on, by its points as a whole
  let side = 0;
  for (let i = 0; i + 1 < platform.length; i += 2) side += nearest(platform[i], platform[i + 1]).side;
  const s = side >= 0 ? 1 : -1;
  const out = platform.slice();
  for (let i = 0; i + 1 < out.length; i += 2) {
    const n = nearest(out[i], out[i + 1]);
    if (n.d > want + 10 || n.side * s >= want) continue; // (well away from the line, or clear of it already)
    out[i] = n.qx + n.nx * s * want;
    out[i + 1] = n.qz + n.nz * s * want;
  }
  return out;
}

/** How high a platform stands, and how long the slope up at each end is. */
export const PLATFORM_HEIGHT = 0.9;
export const PLATFORM_RAMP = 4;

/** Each end of a platform: the foot of its slope, and the way up it (towards the platform). */
export function platformEnds(platform: number[], width = PLATFORM_WIDTH): { x: number; z: number; ux: number; uz: number; w: number }[] {
  const n = platform.length;
  if (n < 4) return [];
  const end = (x0: number, z0: number, x1: number, z1: number) => {
    // (x0, z0) the end, (x1, z1) the point inside it
    const len = Math.hypot(x1 - x0, z1 - z0) || 1;
    const ux = (x1 - x0) / len, uz = (z1 - z0) / len;
    return { x: x0 - ux * PLATFORM_RAMP, z: z0 - uz * PLATFORM_RAMP, ux, uz, w: width };
  };
  return [end(platform[0], platform[1], platform[2], platform[3]), end(platform[n - 2], platform[n - 1], platform[n - 4], platform[n - 3])];
}

/** A platform's line with its slopes on: run out PLATFORM_RAMP metres past each end. */
export function withRamps(platform: number[]): number[] {
  // (the slope's foot only: its width is the platform's)
  const [a, b] = platformEnds(platform);
  return a && b ? [a.x, a.z, ...platform, b.x, b.z] : platform;
}

/** How far up a platform's height (x, z) is: 0 at the foot of a slope, 1 on the platform. */
export function platformRise(ends: { x: number; z: number; ux: number; uz: number; w: number }[], x: number, z: number): number {
  let rise = 1;
  for (const e of ends) {
    const along = (x - e.x) * e.ux + (z - e.z) * e.uz;
    const across = Math.abs((x - e.x) * -e.uz + (z - e.z) * e.ux);
    if (along > -0.5 && along < PLATFORM_RAMP && across < e.w) rise = Math.min(rise, Math.max(0, along / PLATFORM_RAMP));
  }
  return rise;
}

// Track geometry is immutable. Trimming a line creates a fresh points array.
// Cache bounds for short runs of consecutive segments, including both endpoints.
const trackBounds = new WeakMap<number[], Float64Array>();
const BLOCK = 64; // 32 x,z pairs

function boundsFor(points: number[]) {
  const cached = trackBounds.get(points);
  if (cached) return cached;
  const bounds = new Float64Array(4*Math.ceil((points.length-2)/BLOCK));
  for (let start=0, b=0; start+3<points.length; start+=BLOCK, b+=4) {
    let x0=Infinity, x1=-Infinity, z0=Infinity, z1=-Infinity;
    const last = Math.min(start+BLOCK,points.length-2);
    for (let i=start;i<=last;i+=2) {
      x0=Math.min(x0,points[i]); x1=Math.max(x1,points[i]);
      z0=Math.min(z0,points[i+1]); z1=Math.max(z1,points[i+1]);
    }
    bounds.set([x0,x1,z0,z1],b);
  }
  trackBounds.set(points,bounds);
  return bounds;
}

/** How far along the line the point nearest (x, z) is. */
export function nearestAlong(r: { points: number[]; at: number[] }, x: number, z: number): number {
  const pts = r.points, bounds = boundsFor(pts);
  let best = 0, bestD = Infinity;
  // A sampled vertex gives an upper bound even when approaching from the
  // far end of the line. Visit surviving segments in order to preserve ties.
  for (let i=0;i<pts.length;i+=BLOCK) {
    const dx=pts[i]-x, dz=pts[i+1]-z;
    bestD=Math.min(bestD,dx*dx+dz*dz);
  }
  let limit = bestD + 1e-6;
  bestD = Infinity;
  for (let start=0,b=0;b<bounds.length;start+=BLOCK,b+=4) {
    const dx=Math.max(0,bounds[b]-x,x-bounds[b+1]);
    const dz=Math.max(0,bounds[b+2]-z,z-bounds[b+3]);
    if (dx*dx+dz*dz > limit) continue;
    const end=Math.min(start+BLOCK,pts.length-2);
    for (let i=start;i<end;i+=2) {
      const ax=pts[i], az=pts[i+1], ex=pts[i+2]-ax, ez=pts[i+3]-az;
      const len2 = ex*ex+ez*ez || 1;
      const t = Math.max(0, Math.min(1, ((x-ax)*ex+(z-az)*ez)/len2));
      const d = Math.hypot(x-ax-ex*t,z-az-ez*t);
      if (d < bestD) {
        bestD = d;
        limit = d*d+1e-6;
        best = r.at[i/2]+t*Math.sqrt(len2);
      }
    }
  }
  return best;
}

/** The point `along` metres down the line, and which way the line runs there (0 north, positive turns left). */
export function trackAt(r: Track, along: number): { x: number; z: number; heading: number } {
  const s = Math.max(0, Math.min(r.length, along));
  let i = 0;
  let hi = r.at.length-2;
  while (i < hi) {
    const mid = (i+hi) >>> 1;
    if (r.at[mid+1] < s) i = mid+1;
    else hi = mid;
  }
  const ax = r.points[i * 2], az = r.points[i * 2 + 1], bx = r.points[i * 2 + 2], bz = r.points[i * 2 + 3];
  const seg = r.at[i + 1] - r.at[i] || 1;
  const t = (s - r.at[i]) / seg;
  return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, heading: Math.atan2(-(bx - ax), -(bz - az)) };
}

/** The road a train running `dir` takes at `along`: -1 the line's own, else the loop's (keeping left). */
export function roadOf(r: Railway, along: number, dir: 1 | -1): number {
  return r.loops.findIndex((l) => along > l.from && along < l.to && l.left === dir);
}

/** The point `along` metres down the line on road `road` (-1 the line's, else that loop's), and its heading. */
export function roadAt(r: Railway, along: number, road: number): { x: number; z: number; heading: number } {
  const l = road >= 0 ? r.loops[road] : undefined;
  if (!l) return trackAt(r, along);
  return trackAt(l, ((along - l.from) / (l.to - l.from || 1)) * l.length);
}

/**
 * Where a station's things stand (its shelter, nameboard and departure board): on the platform nearest the
 * station, at the point of its middle line nearest the station; `side` the way from its track to it, as
 * the line's right (cos h, -sin h) is 1. With no platform, 5.5 m from the line on the station's side.
 */
export function stationSpot(r: Railway, st: Station): { x: number; z: number; heading: number; side: 1 | -1 } {
  let best: { x: number; z: number } | undefined;
  let bestD = Infinity;
  for (const pl of r.platforms) {
    for (let i = 0; i + 3 < pl.length; i += 2) {
      const ax = pl[i], az = pl[i + 1], ex = pl[i + 2] - ax, ez = pl[i + 3] - az;
      const len2 = ex * ex + ez * ez || 1;
      const t = Math.max(0, Math.min(1, ((st.x - ax) * ex + (st.z - az) * ez) / len2));
      const x = ax + ex * t, z = az + ez * t, d = Math.hypot(st.x - x, st.z - z);
      if (d < bestD) (bestD = d), (best = { x, z });
    }
  }
  const p = trackAt(r, best ? nearestAlong(r, best.x, best.z) : st.along);
  const rx = Math.cos(p.heading), rz = -Math.sin(p.heading);
  const from = best ?? st;
  const side = (from.x - p.x) * rx + (from.z - p.z) * rz >= 0 ? 1 : -1;
  if (best && bestD < 40) return { x: best.x, z: best.z, heading: p.heading, side };
  return { x: p.x + rx * side * 5.5, z: p.z + rz * side * 5.5, heading: p.heading, side };
}

export type Train = { along: number; dir: 1 | -1; speed: number; waiting: number; waited: number; at?: string };

export function newTrain(along: number, dir: 1 | -1): Train {
  return { along, dir, speed: 0, waiting: 0, waited: 0 };
}

/**
 * Move a train on `dt` seconds; tells you when it pulls in to or out of a station. `limit`, a signal's: how
 * far along the line it may go (in its direction): it brakes to stand there, and goes on once it moves.
 */
export function stepTrain(t: Train, r: Railway, dt: number, limit?: number): { arrived?: string; departed?: string } | undefined {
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
  const place = next ? next.along : t.dir === 1 ? r.length : 0;
  // (the signal's limit, where it comes before the next stop: stood at, not stopped at as a station)
  const signal = limit !== undefined && (limit - place) * t.dir < 0;
  const stopAt = signal ? limit! : place;
  if (signal && (stopAt - t.along) * t.dir <= 0.05) {
    t.speed = 0;
    return undefined;
  }
  const togo = Math.abs(stopAt - t.along);
  const canDo = Math.sqrt(2 * BRAKE * Math.max(0, togo - 0.5));
  const target = Math.min(LINE_SPEED, canDo);
  t.speed = target > t.speed ? Math.min(target, t.speed + ACCEL * dt) : Math.max(target, t.speed - BRAKE * 2 * dt);
  t.along += t.dir * Math.min(t.speed * dt, togo);
  if (signal) {
    if (Math.abs(stopAt - t.along) < 0.5 && t.speed < 1.5) t.speed = 0; // (stood at the signal: no station, no wait)
    return undefined;
  }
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

/** Metres of line kept past the first and last stations in the built world, as the pipeline's railway.py RUN_ON:
 * out of sight from them (signalling.ts SIGHT and its edge), so trains come and go unseen, and the signals
 * have line to hold one on out of sight (at 1500 m four trains locked round Porthmadog's loop). */
export const RUN_ON = 3000;

/**
 * The line cut down to the stations `keep` accepts (those in the built world), running `beyond` metres
 * past the first and last of them, so trains and timetables never set off into the unbuilt distance.
 */
export function trimRailway(r: Railway, keep: (x: number, z: number) => boolean, beyond = RUN_ON): Railway {
  const kept = r.stations.filter((s) => keep(s.x, s.z));
  if (kept.length < 2) return r;
  let from = Math.max(0, kept[0].along - beyond);
  let to = Math.min(r.length, kept[kept.length - 1].along + beyond);
  // (a loop it reaches into, kept whole: never cut in half)
  for (const l of r.loops) {
    if (l.to <= from || l.from >= to) continue;
    from = Math.max(0, Math.min(from, l.from - 1));
    to = Math.min(r.length, Math.max(to, l.to + 1));
  }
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
    platformWidths: r.platformWidths,
    crossings: r.crossings,
    loops: r.loops.filter((l) => l.to > from && l.from < to).map((l) => ({ points: l.points, ref: l.ref })),
    sidings: r.sidings.filter((sd) => sd.points.some((_v, i) => i % 2 === 0 && distanceTo(r.points, sd.points[i], sd.points[i + 1]) < 50 && (() => {
      const a = nearestAlong(r, sd.points[i], sd.points[i + 1]);
      return a >= from && a <= to;
    })())).map((sd) => sd.points),
  });
}

/** Whether a railway file has a line at all (a region without one has its file, its line empty). */
export function hasRailway(json: unknown): boolean {
  const line = (json as { line?: unknown } | null)?.line;
  return Array.isArray(line) && line.length >= 4;
}
