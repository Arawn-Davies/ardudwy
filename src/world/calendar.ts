import { sunAt } from "./sky";

/**
 * Dates, the moon and the stars. A day number counts days from 1 January
 * 1970; the game starts on today's real date and turns over at midnight.
 * The moon's phase follows the real synodic month from a known new moon,
 * and it rises about fifty minutes later each day, opposite the sun at full.
 */

const DAY_MS = 86_400_000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function dayNumber(year: number, month: number, day: number): number {
  return Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);
}

/** Today's real date as a day number. */
export function today(): number {
  const d = new Date();
  return dayNumber(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export function dateOf(n: number): { year: number; month: number; day: number; weekday: number } {
  const d = new Date(n * DAY_MS);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: d.getUTCDay() };
}

export function dateText(n: number): string {
  const d = dateOf(n);
  return `${WEEKDAYS[d.weekday]} ${d.day} ${MONTHS[d.month - 1]} ${d.year}`;
}

const SYNODIC = 29.530588853; // days from new moon to new moon
const KNOWN_NEW = Date.UTC(2000, 0, 6, 18, 14) / DAY_MS; // a new moon, in days since 1970

/** The moon at `minutes` past midnight on day `n`: phase 0 new, 0.5 full; lit fraction; name; waxing. */
export function moonPhase(n: number, minutes: number) {
  const t = n + minutes / 1440;
  const phase = ((((t - KNOWN_NEW) / SYNODIC) % 1) + 1) % 1;
  const illumination = (1 - Math.cos(phase * Math.PI * 2)) / 2;
  const names = ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent"];
  const name = names[Math.floor(phase * 8 + 0.5) % 8];
  return { phase, illumination, name, waxing: phase < 0.5 };
}

/** Unit vector towards the moon: the sun's path, behind it by the phase of the month. */
export function moonAt(n: number, minutes: number): { x: number; y: number; z: number } {
  const { phase } = moonPhase(n, minutes);
  return sunAt(minutes - phase * 1440);
}

/** `count` stars as unit directions with a brightness, mostly faint; the same seed gives the same sky. */
export function scatterStars(count: number, seed: number): { x: number; y: number; z: number; brightness: number }[] {
  let s = seed >>> 0 || 1;
  const rand = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const out = [];
  while (out.length < count) {
    const y = rand() * 1.15 - 0.15; // from a little below the horizon to the top
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    const b = Math.pow(rand(), 6); // many faint, a few bright
    out.push({ x: Math.cos(a) * r, y, z: Math.sin(a) * r, brightness: 0.15 + 0.85 * b });
  }
  return out;
}
