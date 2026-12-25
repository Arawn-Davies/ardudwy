/**
 * An engine's revs, for its sound only: the car itself has no gears (car.ts), so these are worked out from how fast
 * it's going and how hard it's being driven, and nothing about how it handles changes.
 */
export type Motor = "petrol" | "bike" | "diesel";
export type Revs = {
  rpm: number;
  /** 1 upwards (reverse is geared as first). */
  gear: number;
  /** How hard it's pulling, 0 to 1. */
  load: number;
};

export const IDLE: Record<Motor, number> = { petrol: 850, bike: 1200, diesel: 700 };
export const REDLINE: Record<Motor, number> = { petrol: 6400, bike: 9000, diesel: 3200 };

/** The speed (m/s) each gear reaches at the red line. */
const GEARS: Record<Motor, number[]> = {
  petrol: [13, 23, 34, 47, 64, 90],
  bike: [16, 26, 36, 47, 60, 80],
  diesel: [7, 12, 18, 26, 36, 50],
};
const SHIFT_AT = 0.35; // seconds at least between one change and the next
const SETTLE = 9; // how quickly the revs come to where they should be, per second
const FASTEST = 14000; // and never quicker than this, rpm per second

export const newRevs = (motor: Motor = "petrol"): Revs & { since: number } => ({ rpm: IDLE[motor], gear: 1, load: 0, since: 1 });

/** One step: `speed` m/s either way, `throttle` -1 to 1; `free`: the wheels are off the ground, or spinning. */
export function stepRevs(r: Revs & { since?: number }, motor: Motor, v: { speed: number; throttle: number; free?: boolean }, dt: number): void {
  const idle = IDLE[motor], top = REDLINE[motor], gears = GEARS[motor];
  const speed = Math.abs(v.speed);
  // the throttle: forward, or backward in reverse; against the way it's going, it's the brake
  const gas = Math.abs(v.speed) < 1 || Math.sign(v.throttle) === Math.sign(v.speed) ? Math.min(1, Math.abs(v.throttle)) : 0;
  r.since = (r.since ?? 1) + dt;
  const inGear = (g: number) => (speed / gears[g - 1]) * top;
  if (r.since > SHIFT_AT && !v.free) {
    if (v.speed < 0) r.gear = 1;
    else if (r.gear < gears.length && inGear(r.gear) > top * (0.42 + 0.52 * gas)) r.gear++, (r.since = 0);
    else if (r.gear > 1 && inGear(r.gear) < top * (0.2 + 0.18 * gas)) r.gear--, (r.since = 0);
  }
  // pulling away the clutch slips: revs before there's speed to go with them
  const slipping = r.gear === 1 ? idle + gas * (top * 0.38 - idle) * Math.max(0, 1 - speed / 6) : idle;
  const want = v.free ? idle + gas * (top - idle) * 0.97 : Math.min(top, Math.max(slipping, inGear(r.gear)));
  const by = (want - r.rpm) * Math.min(1, SETTLE * dt);
  r.rpm = Math.min(top, Math.max(idle * 0.9, r.rpm + Math.max(-FASTEST * dt, Math.min(FASTEST * dt, by))));
  r.load += (gas - r.load) * Math.min(1, 10 * dt);
}

export type Layer = { sound: "engine-idle" | "engine-mid" | "engine-high" | "moto" | "diesel"; gain: number; rate: number };

/** The revs each loop was made at (render.ts), a car's from low to high. */
const PETROL = [
  { sound: "engine-idle", rpm: 900 },
  { sound: "engine-mid", rpm: 2640 },
  { sound: "engine-high", rpm: 5280 },
] as const;
const MOTO = 4800, DIESEL = 1440;

/** What to play for an engine: one loop bent to its revs, or two either side of them blended. `pitch` is the car's own voice. */
export function layersOf(r: Revs, motor: Motor, pitch = 1): Layer[] {
  const loud = 0.55 + 0.45 * r.load;
  if (motor === "bike") return [{ sound: "moto", gain: loud, rate: (r.rpm / MOTO) * pitch }];
  if (motor === "diesel") return [{ sound: "diesel", gain: loud, rate: (r.rpm / DIESEL) * pitch }];
  const k = r.rpm < PETROL[1].rpm ? 0 : 1;
  const a = PETROL[k], b = PETROL[k + 1];
  // (how far from one to the other by ear: by ratio, not by difference; and mostly one or the other, not a muddle of both)
  const u = Math.max(0, Math.min(1, (Math.log(r.rpm / a.rpm) / Math.log(b.rpm / a.rpm) - 0.25) / 0.48));
  return [
    { sound: a.sound, gain: loud * Math.cos((u * Math.PI) / 2), rate: (r.rpm / a.rpm) * pitch },
    { sound: b.sound, gain: loud * Math.sin((u * Math.PI) / 2), rate: (r.rpm / b.rpm) * pitch },
  ].filter((l) => l.gain > 0.01);
}
