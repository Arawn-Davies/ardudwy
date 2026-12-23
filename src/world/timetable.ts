/**
 * The Cambrian Coast timetable: a train from each end of the line every hour through the day, calling at
 * every station. Most run to time: a quarter run a few minutes late, and one in twenty is a rail
 * replacement coach instead. The same day always
 * has the same timetable and the same misfortunes.
 */

import { DWELL, LINE_SPEED, type Railway } from "./railway";

export const DELAY_CHANCE = 0.25;
export const REPLACE_CHANCE = 0.05;
const FIRST = 6 * 60; // the first train, minutes past midnight
const LAST = 22 * 60;
const EVERY = 60; // minutes between services from each end
// minutes past the hour the down trains leave the far end: on the half hour, the two ways met each other
// clear of Harlech's loop all day (the line running to Llwyngwril); from :45 to :00 they cross in it
const DOWN_AT = 50;
const SECONDS_PER_MINUTE = 2; // the game's clock: two real seconds a game minute

export type Service = { id: string; dir: 1 | -1; depart: number; delay: number; replaced: boolean };

function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 3266489917) >>> 0) / 4294967296);
}

export function servicesFor(day: number, r: Railway): Service[] {
  void r;
  const out: Service[] = [];
  for (const dir of [1, -1] as const) {
    for (let t = FIRST + (dir === 1 ? 0 : DOWN_AT); t <= LAST; t += EVERY) {
      const rand = seeded(day * 7919 + t * 31 + (dir === 1 ? 1 : 2));
      const delay = rand() < DELAY_CHANCE ? 2 + Math.floor(rand() * 9) : 0;
      const replaced = rand() < REPLACE_CHANCE;
      out.push({ id: `${day}:${dir}:${t}`, dir, depart: t, delay, replaced });
    }
  }
  return out.sort((a, b) => a.depart - b.depart);
}

/**
 * The services running on `day`: yesterday's too (timed from minutes before midnight, so yesterday's 22:00
 * leaves at -120), since a run takes hours and the evening's trains are still going after midnight.
 */
export function servicesAround(day: number, r: Railway): Service[] {
  return [...servicesFor(day - 1, r).map((s) => ({ ...s, depart: s.depart - 1440 })), ...servicesFor(day, r)];
}

/** Where (metres along the line) service `s` is `seconds` after it left: running, and stood at each station. */
export function alongAfter(s: Pick<Service, "dir">, r: Railway, seconds: number): number {
  const from = s.dir === 1 ? 0 : r.length;
  const speed = LINE_SPEED * 0.8;
  const stops = r.stations.map((x) => Math.abs(x.along - from)).filter((d) => d > 1).sort((a, b) => a - b);
  let at = 0;
  let left = seconds;
  for (const d of stops) {
    const run = (d - at) / speed;
    if (left <= run) return from + s.dir * (at + left * speed);
    left -= run;
    at = d;
    if (left <= DWELL) return from + s.dir * at; // stood at the station
    left -= DWELL;
  }
  return from + s.dir * Math.min(r.length, at + left * speed);
}

/** When (game minutes past midnight, as timetabled) service `s` calls at station `name`. */
export function timeAt(s: Service, r: Railway, name: string): number | undefined {
  const st = r.stations.find((x) => x.name === name);
  if (!st) return undefined;
  const from = s.dir === 1 ? 0 : r.length;
  const distance = Math.abs(st.along - from);
  const stopsBefore = r.stations.filter((x) => Math.abs(x.along - from) < distance - 1).length;
  const seconds = distance / (LINE_SPEED * 0.8) + stopsBefore * DWELL; // a little under line speed, with stops
  return s.depart + Math.round(seconds / SECONDS_PER_MINUTE);
}

export type BoardRow = { due: number; to: string; status: string; service: Service };

/** The next `n` departures from station `name` after `now` (minutes past midnight) on `day`. */
export function boardFor(name: string, now: number, day: number, r: Railway, n: number): BoardRow[] {
  const ends = { 1: r.stations[r.stations.length - 1]?.name ?? "", [-1]: r.stations[0]?.name ?? "" } as Record<1 | -1, string>;
  const rows: BoardRow[] = [];
  for (const s of servicesAround(day, r)) {
    if (ends[s.dir] === name) continue; // it ends here
    const due = timeAt(s, r, name);
    if (due === undefined || due + s.delay < now) continue;
    rows.push({
      due,
      to: ends[s.dir],
      status: s.replaced ? "Rail replacement bus" : s.delay > 0 ? `Delayed ${s.delay} min` : "On time",
      service: s,
    });
  }
  return rows.sort((a, b) => a.due - b.due).slice(0, n);
}

/** "HH:MM" for minutes past midnight. */
export const hhmm = (m: number) => {
  // rounded first, then wrapped: yesterday's late trains (minutes below 0) read 23:53, not "-1:-7"; 1439.6 is 00:00
  const r = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(r / 60)).padStart(2, "0")}:${String(r % 60).padStart(2, "0")}`;
};
