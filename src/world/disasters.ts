/**
 * Natural disasters: once in a while (a 1% chance each game hour) the coast turns on you. A storm surge
 * floods the low ground, an earthquake shakes the town, or a gale blows through with lightning. Each
 * builds, peaks and dies away over its length (game minutes).
 */

export const DISASTER_CHANCE = 0.01;
export type DisasterKind = "surge" | "earthquake" | "gale";
export type Disaster = { kind: DisasterKind; start: number; length: number; magnitude?: number };

const LENGTHS: Record<DisasterKind, number> = { surge: 90, earthquake: 3, gale: 120 };

/** Roll for a disaster beginning at `now` (game minutes since the start): one in a hundred. */
export function rollDisaster(rand: () => number, now: number): Disaster | undefined {
  if (rand() >= DISASTER_CHANCE) return undefined;
  const kinds: DisasterKind[] = ["surge", "earthquake", "gale"];
  const kind = kinds[Math.floor(rand() * kinds.length) % kinds.length];
  return { kind, start: now, length: LENGTHS[kind] };
}

/** How strong it is at `now`, 0 to 1: rising through its first half, falling through its second. */
export function intensityOf(d: Disaster, now: number): number {
  const t = (now - d.start) / d.length;
  if (t <= 0 || t >= 1) return 0;
  return Math.sin(t * Math.PI) ** 0.7;
}

/** What a disaster is doing this frame: the sea's rise, the camera's shake, and whether lightning struck. */
export type DisasterNow = { floodRise: number; quake: number; lightning: boolean };

/**
 * The natural disasters as they play out: a one-in-a-hundred chance each game hour (or started by God
 * Mode or the console), the warnings, and what each does while it lasts (a surge floods the low ground, a
 * gale brings rain and gusts that shove the car and lightning, an earthquake shakes everything, knocks the
 * car about and frays your nerves). Shared by the web game and the native ports.
 */
export function createDisasterRun(o: { say: (text: string) => void; quakeStarts?: (magnitude: number) => void }) {
  let disaster: Disaster | undefined;
  let hour = -1;
  /** Start one: false if one's already on (it says so). */
  const start = (d: Disaster): boolean => {
    // one at a time: another started (God Mode, the console) while one's on would cut it off (a surge's 3 m of
    // water gone in a frame)
    if (disaster) {
      o.say("One disaster at a time");
      return false;
    }
    disaster = { ...d, length: d.length || { surge: 90, earthquake: 3, gale: 120 }[d.kind] };
    if (d.kind === "earthquake") o.quakeStarts?.(d.magnitude ?? 6); // everyone runs
    o.say(
      d.kind === "surge"
        ? "STORM SURGE: get to high ground"
        : d.kind === "earthquake"
          ? "EARTHQUAKE!"
          : "GALE WARNING",
    );
    return true;
  };
  return {
    start,
    current: () => disaster,
    /**
     * Step on to game minute `nowMin` (days * 1440 + minutes), `dt` seconds on, `nowMs` the wall clock (for
     * the gusts): it acts on the weather, your car (if you're driving it) and your sanity.
     */
    step(
      nowMin: number,
      dt: number,
      nowMs: number,
      w: { weather: { kind: string; next: string; blend: number; left: number }; car?: { x: number; damage: number }; habit: { sanity: number }; rand?: () => number },
    ): DisasterNow {
      const rand = w.rand ?? Math.random;
      const h = Math.floor(nowMin / 60);
      if (h !== hour) {
        hour = h;
        if (!disaster) {
          const d = rollDisaster(rand, nowMin);
          if (d) start(d);
        }
      }
      const I = disaster ? intensityOf(disaster, nowMin) : 0;
      // over, or the clock turned back to before it began (God Mode, the console): ended either way
      if (disaster && (nowMin > disaster.start + disaster.length || nowMin < disaster.start)) {
        o.say(disaster.kind === "surge" ? "Water going down" : disaster.kind === "gale" ? "Wind dropping" : "Earthquake over");
        disaster = undefined;
      }
      const out: DisasterNow = { floodRise: disaster?.kind === "surge" ? 3 * I : 0, quake: 0, lightning: false };
      if (disaster?.kind === "gale" && I > 0) {
        // the rain comes in over the usual blend, not all at once
        // (a blend already under way finishes first, rather than the sky jumping back to where it began)
        if (w.weather.next !== "rain" && w.weather.blend >= 1) {
          w.weather.next = "rain";
          w.weather.blend = w.weather.kind === "rain" ? 1 : 0;
        }
        w.weather.left = Math.max(w.weather.left, 60);
        // gusts shove the car about
        if (w.car) w.car.x += Math.sin(nowMs / 700) * Math.sin(nowMs / 2300) * 2.5 * I * dt;
        if (rand() < dt * 0.25 * I) out.lightning = true;
      }
      if (disaster?.kind === "earthquake" && I > 0) {
        const shaking = I * ((disaster.magnitude ?? 6) / 6) ** 2;
        out.quake = 0.35 * shaking;
        if (w.car) w.car.damage = Math.min(99, w.car.damage + dt * 4 * shaking);
        w.habit.sanity = Math.max(0, w.habit.sanity - dt * 1.5 * shaking);
      }
      return out;
    },
  };
}

/** Local gameplay impulse. Light tremors shake the camera without wrecking the street. */
export function quakeForce(magnitude: number, distance: number) {
  return Math.max(0, (magnitude - 3) * 4 - distance * 0.3);
}
