import { powered } from "../game/fuel";
import { waveHeight } from "../world/waterLook";

/**
 * Boats, the web game's and the ports' alike: each kind's handling, the wind, and the step that moves a boat
 * on the water (pushed by its engine, oars or sail, turned by its rudder, slowed by drag; it bobs on the waves
 * the water's shader draws, and grounds at the shore).
 */
export type BoatKind = "rowing" | "dinghy" | "motor" | "yacht" | "jetski";

export type BoatSpec = {
  name: string;
  /** Top speed, m/s (the yacht's: under full sail on its best point, in a full wind). */
  top: number;
  /** m/s gained a second at full throttle. */
  accel: number;
  /** Radians a second at full rudder, once moving. */
  turn: number;
  /** Of its speed lost a second with no power. */
  drag: number;
  length: number;
  width: number;
};

export const BOATS: Record<BoatKind, BoatSpec> = {
  rowing: { name: "rowing boat", top: 2, accel: 0.8, turn: 0.9, drag: 0.35, length: 3.6, width: 1.4 },
  dinghy: { name: "dinghy", top: 4, accel: 1.5, turn: 0.8, drag: 0.3, length: 3.8, width: 1.6 },
  motor: { name: "motor boat", top: 9, accel: 2.5, turn: 0.6, drag: 0.25, length: 6.5, width: 2.4 },
  yacht: { name: "yacht", top: 4.5, accel: 0.8, turn: 0.45, drag: 0.15, length: 8.5, width: 2.8 },
  jetski: { name: "jet ski", top: 14, accel: 5, turn: 1.8, drag: 0.5, length: 3, width: 1.1 },
};
/**
 * How much of the waves' height a boat rides: the water's drawn as a flat sheet (the waves only shade it), so a
 * boat riding their whole height (±0.75 m) sinks through it; a tenth of it bobs it without that.
 */
export const BOB = 0.1;
/** The yacht under motor, its sail down, m/s. */
export const YACHT_MOTOR = 1.8;
/** How far astern a boat goes, of its top speed. */
const REVERSE = 0.3;

export type Boat = {
  fuel?: number;
  unlimitedFuel?: boolean;
  kind: BoatKind;
  x: number;
  z: number;
  /** As a mesh's rotation.y: forward is (-sin, -cos). */
  heading: number;
  speed: number;
  /** Its waterline, bobbing. */
  y: number;
  /** The water's level under it (its last afloat). */
  level: number;
  /** The yacht's sail up (else it motors). */
  sail: boolean;
};

export const newBoat = (kind: BoatKind, x: number, z: number, heading: number): Boat => ({ kind, x, z, heading, speed: 0, y: 0, level: 0, sail: true });

/** The wind: where it comes from (a heading that points into it) and its strength, 0..1. */
export type Wind = { from: number; strength: number };

/** A steady south-westerly, stronger in the afternoon, lighter at night. */
export function windAt(minutes: number): Wind {
  return { from: (3 * Math.PI) / 4, strength: 0.55 + 0.3 * Math.sin((2 * Math.PI * (minutes - 9 * 60)) / 1440) };
}

/** How well a yacht heading `heading` sails in `wind`, 0..1: nothing within 40° of it, best across it. */
export function sailDrive(heading: number, wind: Wind): number {
  let off = Math.abs(heading - wind.from) % (2 * Math.PI);
  if (off > Math.PI) off = 2 * Math.PI - off;
  const noGo = (40 * Math.PI) / 180;
  if (off < noGo) return 0;
  if (off < Math.PI / 2) {
    const u = (off - noGo) / (Math.PI / 2 - noGo);
    return u * u * (3 - 2 * u);
  }
  return 1 - 0.3 * ((off - Math.PI / 2) / (Math.PI / 2)); // (a run, dead downwind, is slower than a reach)
}

/**
 * One step: `input` throttle -1..1 (oars, engine, the yacht's sheet), steer -1..1 (right +); `surface` the
 * water's level at (x, z), undefined where it's dry; `t` seconds, for the waves. "grounded" if its bow met
 * the shore (it stops there).
 */
export function stepBoat(b: Boat, input: { throttle: number; steer: number }, dt: number, surface: (x: number, z: number) => number | undefined, wind: Wind, t: number): "grounded" | undefined {
  const spec = BOATS[b.kind];
  let throttle = Math.max(-1, Math.min(1, input.throttle));
  if (!(b.kind === "yacht" && b.sail) && !powered(b,Math.abs(throttle),dt,25)) throttle=0;
  let target: number;
  if (b.kind === "yacht" && b.sail) target = Math.max(0, throttle) * spec.top * sailDrive(b.heading, wind) * wind.strength;
  else target = (throttle >= 0 ? 1 : REVERSE) * throttle * (b.kind === "yacht" ? YACHT_MOTOR : spec.top);
  if (throttle === 0) b.speed *= Math.max(0, 1 - spec.drag * dt);
  else b.speed += Math.max(-spec.accel * 2 * dt, Math.min(spec.accel * dt, target - b.speed));
  // the rudder bites with way on (oars turn it even at rest)
  const bite = b.kind === "rowing" ? 1 : Math.min(1, Math.abs(b.speed) / 1.5 + 0.15);
  b.heading -= Math.max(-1, Math.min(1, input.steer)) * spec.turn * bite * dt * Math.sign(b.speed || 1);
  const fx = -Math.sin(b.heading), fz = -Math.cos(b.heading);
  const nx = b.x + fx * b.speed * dt, nz = b.z + fz * b.speed * dt;
  const end = (Math.sign(b.speed) || 1) * (spec.length / 2);
  let grounded: "grounded" | undefined;
  if (surface(nx + fx * end, nz + fz * end) === undefined) {
    b.speed = 0;
    grounded = "grounded";
  } else {
    b.x = nx;
    b.z = nz;
  }
  const level = surface(b.x, b.z);
  if (level !== undefined) b.level = level;
  b.y = b.level + BOB * waveHeight(b.x, b.z, t);
  return grounded;
}

/** Where you go leaving a boat: onto dry land beside it if there's some, else into the water beside it. */
export function stepAshore(b: Boat, dry: (x: number, z: number) => boolean): { x: number; z: number; swimming: boolean } {
  const spec = BOATS[b.kind];
  const fx = -Math.sin(b.heading), fz = -Math.cos(b.heading);
  const rx = -fz, rz = fx; // (its right)
  for (const reach of [spec.width / 2 + 0.8, spec.width / 2 + 2, spec.width / 2 + 3])
    for (const [ax, az] of [[rx, rz], [-rx, -rz], [fx, fz], [-fx, -fz]] as const) {
      const r = ax === fx || ax === -fx ? spec.length / 2 + (reach - spec.width / 2) : reach;
      const x = b.x + ax * r, z = b.z + az * r;
      if (dry(x, z)) return { x, z, swimming: false };
    }
  return { x: b.x + rx * (spec.width / 2 + 0.8), z: b.z + rz * (spec.width / 2 + 0.8), swimming: true };
}
