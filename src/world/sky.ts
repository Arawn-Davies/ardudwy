import { batches, finish, type Job } from "../shared/slices";
import type { Road } from "./roads";

/**
 * Time of day and weather. Two real seconds make one game minute, so a day
 * lasts 48 real minutes. The sun rises about six and sets about six; the
 * weather wanders between clear, cloudy, rain and fog, blending as it turns.
 */

export const SECONDS_PER_MINUTE = 2;
const DAY = 24 * 60;

/** Minutes past midnight, and (if kept) the day number, which turns over at midnight. */
export type Clock = { minutes: number; day?: number };

export function stepClock(c: Clock, dt: number): void {
  const t = c.minutes + dt / SECONDS_PER_MINUTE;
  if (c.day !== undefined) c.day += Math.floor(t / DAY);
  c.minutes = ((t % DAY) + DAY) % DAY;
}

export function clockText(minutes: number): string {
  const m = Math.floor(minutes) % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/**
 * Unit vector towards the sun at `minutes` past midnight (x east, y up, z south),
 * and its elevation in radians.
 */
export function sunAt(minutes: number): { x: number; y: number; z: number; elevation: number } {
  const angle = ((minutes - 6 * 60) / DAY) * Math.PI * 2; // 0 at six in the morning, pi at six at night
  const elevation = Math.sin(angle) * 0.95; // about 55 degrees at noon
  const azimuth = angle; // east at dawn, south at noon, west at dusk
  const flat = Math.cos(elevation);
  return {
    x: Math.cos(azimuth) * flat,
    y: Math.sin(elevation),
    z: Math.sin(azimuth) * flat,
    elevation,
  };
}

export type WeatherKind = "clear" | "cloudy" | "rain" | "fog" | "snow" | "thunderstorm";
/** The weather turning from `kind` to `next`; `blend` runs 0 to 1 as it does; `left` is seconds until the next change. */
export type Weather = { kind: WeatherKind; next: WeatherKind; blend: number; left: number; /** Held by God Mode. */ held?: boolean };

const WEATHER: Record<WeatherKind, { sun: number; fog: number; rain: number; dim: number }> = {
  clear: { sun: 1, fog: 0.000032, rain: 0, dim: 0 },
  cloudy: { sun: 0.55, fog: 0.00006, rain: 0, dim: 0.35 },
  rain: { sun: 0.3, fog: 0.00014, rain: 1, dim: 0.7 },
  snow: { sun: 0.42, fog: 0.00044, rain: 0.85, dim: 0.42 },
  thunderstorm: { sun: 0.13, fog: 0.00023, rain: 1, dim: 0.93 },
  fog: { sun: 0.4, fog: 0.0012, rain: 0, dim: 0.75 },
};
// Where each kind of weather tends to go next (Welsh coast: rain is never far off).
const NEXT: Record<WeatherKind, [WeatherKind, number][]> = {
  clear: [["clear", 0.45], ["cloudy", 0.45], ["fog", 0.1]],
  cloudy: [["clear", 0.35], ["cloudy", 0.2], ["rain", 0.35], ["fog", 0.1]],
  rain: [["cloudy", 0.55], ["rain", 0.25], ["fog", 0.1], ["thunderstorm", 0.1]],
  thunderstorm: [["rain", 0.8], ["cloudy", 0.2]],
  snow: [["cloudy", 0.7], ["snow", 0.3]],
  fog: [["cloudy", 0.5], ["clear", 0.3], ["fog", 0.2]],
};
const BLEND_TIME = 25; // real seconds to turn from one weather to the next

export function newWeather(): Weather {
  return { kind: "clear", next: "clear", blend: 1, left: 180 };
}

/**
 * God Mode's weather: `kind` holds it there; undefined lets it go, and it changes again in a few minutes as
 * usual (it was left counting down from 9999 s: hours of the same weather after God Mode let go).
 */
export function holdWeather(w: Weather, kind: WeatherKind | undefined, rand: () => number = Math.random): void {
  if (kind) {
    w.kind = w.next = kind;
    w.blend = 1;
    w.left = 9999;
    w.held = true;
  } else if (w.held) {
    w.held = false;
    w.left = 90 + rand() * 150;
  }
}

export function stepWeather(w: Weather, dt: number, rand: () => number, day?: number): void {
  if (w.blend < 1) {
    w.blend = Math.min(1, w.blend + dt / BLEND_TIME);
    if (w.blend >= 1) w.kind = w.next;
    return;
  }
  w.left -= dt;
  if (w.left > 0) return;
  let r = rand();
  let to: WeatherKind = w.kind;
  for (const [k, p] of NEXT[w.kind]) {
    if ((r -= p) <= 0) {
      to = k;
      break;
    }
  }
  if (to === "rain" && day !== undefined) {
    const month = new Date(day*86400000).getUTCMonth();
    if ((month === 11 || month < 2) && rand()<0.25) to = "snow";
  }
  w.next = to;
  w.blend = to === w.kind ? 1 : 0;
  w.left = 90 + rand() * 150;
}

export type Lighting = {
  /** Sun strength, 0 to about 2.6. */
  sun: number;
  /** Sky light strength. */
  ambient: number;
  /** Fog density. */
  fog: number;
  /** How much rain is falling, 0 to 1. */
  rain: number;
  /** 0 by day to 1 at the darkest of night. */
  night: number;
  /** Whether street lamps, lit windows and headlights are on. */
  lampsOn: boolean;
  /** How much cloud or mist hides the sky, 0 clear to about 0.75. */
  cover: number;
};

/** How the world is lit at `minutes` past midnight in weather `w`. */
export function lightingAt(minutes: number, w: Weather): Lighting {
  const mix = (key: "sun" | "fog" | "rain" | "dim") => WEATHER[w.kind][key] * (1 - w.blend) + WEATHER[w.next][key] * w.blend;
  const el = sunAt(minutes).elevation;
  const day = Math.min(1, Math.max(0, (el + 0.1) / 0.35)); // twilight from 6 degrees below the horizon
  const night = 1 - day;
  const dim = mix("dim");
  return {
    sun: 2.6 * day * mix("sun"),
    ambient: 0.32 + 0.6 * day * (1 - dim * 0.4), // never pitch black: moon and sky glow at night
    fog: mix("fog"),
    rain: mix("rain"),
    night,
    lampsOn: night > 0.3 || dim > 0.6,
    cover: dim,
  };
}

const LIT_ROADS = new Set(["trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "living_street"]);
const LAMP_SPACING = 35; // metres
const LAMP_SET_BACK = 0.8; // metres beyond the carriageway's edge

/** Street lights along lit roads, alternating sides. */
export const placeStreetLights = (roads: Road[]): { x: number; z: number }[] => finish(streetLightsJob(roads));
/** placeStreetLights a few roads at a time (slices.ts). */
export function* streetLightsJob(roads: Road[]): Job<{ x: number; z: number }[]> {
  const out: { x: number; z: number }[] = [];
  const light = (road: Road) => {
    if (!LIT_ROADS.has(road.kind)) return;
    const off = road.width / 2 + LAMP_SET_BACK;
    let carry = LAMP_SPACING / 2;
    let side = 1;
    for (let i = 0; i + 3 < road.points.length; i += 2) {
      const ax = road.points[i];
      const az = road.points[i + 1];
      const dx = road.points[i + 2] - ax;
      const dz = road.points[i + 3] - az;
      const len = Math.hypot(dx, dz);
      if (len === 0) continue;
      let t = carry;
      while (t <= len) {
        out.push({ x: ax + (dx / len) * t + (-dz / len) * off * side, z: az + (dz / len) * t + (dx / len) * off * side });
        side = -side;
        t += LAMP_SPACING;
      }
      carry = t - len;
    }
  };
  yield* batches(roads, 60, (some) => some.forEach(light));
  // none left standing in a road (where a lamp along one road lands in a side road at a junction)
  const CELL = 32;
  const cells = new Map<string, { ax: number; az: number; bx: number; bz: number; half: number }[]>();
  const file = (road: Road) => {
    if (!DRIVABLE_KINDS.has(road.kind)) return;
    for (let i = 0; i + 3 < road.points.length; i += 2) {
      const seg = { ax: road.points[i], az: road.points[i + 1], bx: road.points[i + 2], bz: road.points[i + 3], half: road.width / 2 + 0.5 };
      const x0 = Math.floor((Math.min(seg.ax, seg.bx) - seg.half) / CELL), x1 = Math.floor((Math.max(seg.ax, seg.bx) + seg.half) / CELL);
      const z0 = Math.floor((Math.min(seg.az, seg.bz) - seg.half) / CELL), z1 = Math.floor((Math.max(seg.az, seg.bz) + seg.half) / CELL);
      for (let x = x0; x <= x1; x++)
        for (let z = z0; z <= z1; z++) {
          const key = `${x}_${z}`;
          const list = cells.get(key);
          if (list) list.push(seg);
          else cells.set(key, [seg]);
        }
    }
  };
  yield* batches(roads, 40, (some) => some.forEach(file));
  const inRoad = (x: number, z: number) =>
    (cells.get(`${Math.floor(x / CELL)}_${Math.floor(z / CELL)}`) ?? []).some((s) => {
      const dx = s.bx - s.ax, dz = s.bz - s.az;
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2));
      return Math.hypot(s.ax + dx * t - x, s.az + dz * t - z) < s.half;
    });
  const clear: typeof out = [];
  yield* batches(out, 200, (some) => clear.push(...some.filter((l) => !inRoad(l.x, l.z))));
  return clear;
}

const DRIVABLE_KINDS = new Set(["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "service"]);
