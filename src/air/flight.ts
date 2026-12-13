/**
 * A light aircraft you fly: throttle, pitch, roll and a little rudder. Arcade physics, but honest enough
 * to feel like flying: it needs speed to fly, banks to turn, stalls when slow, and only a gentle,
 * wings-level touchdown counts as a landing.
 */

export type Aircraft = {
  x: number;
  y: number;
  z: number;
  /** 0 north, positive turns left. */
  heading: number;
  /** Nose up positive, radians. */
  pitch: number;
  /** Right wing down positive, radians. */
  roll: number;
  speed: number;
  /** 0 to 1. */
  throttle: number;
  grounded: boolean;
  wrecked: boolean;
  /** Metres a second, up positive. */
  climb: number;
};

/** Each -1 to 1 (throttle: up/down change; the rest held deflections). */
export type FlightInput = { throttle: number; pitch: number; roll: number; yaw: number };

const THRUST = 7; // m/s² at full throttle
const DRAG = 0.0022; // per metre: speed² × DRAG
const ROLLING = 0.4; // m/s² on the wheels
const LIFT_OFF = 28; // m/s
const STALL = 22; // m/s: below this it won't hold its height
const ROLL_RATE = 1.4; // rad/s
const MAX_ROLL = 1.1;
const PITCH_RATE = 0.8; // rad/s
const MAX_PITCH = 0.6;
const YAW_RATE = 0.25; // rad/s from the rudder
const G = 9.8;
const GEAR = 1.2; // metres from the ground to the aircraft's middle
const LAND_SINK = 4; // m/s down at most for a landing
const LAND_ROLL = 0.35;
const THROTTLE_RATE = 0.6; // per second
const TRIM = 0.04; // radians: hands off, it settles into this gentle climb

export function newAircraft(x: number, y: number, z: number, ground: (x: number, z: number) => number, heading = 0): Aircraft {
  return { x, y: Math.max(y, ground(x, z) + GEAR), z, heading, pitch: 0, roll: 0, speed: 0, throttle: 0, grounded: true, wrecked: false, climb: 0 };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Advance `dt` seconds. Returns "takeoff", "landed" or "crash" when one happens. */
export function stepAircraft(a: Aircraft, input: FlightInput, dt: number, ground: (x: number, z: number) => number): "takeoff" | "landed" | "crash" | undefined {
  if (a.wrecked || dt <= 0) return undefined;
  a.throttle = clamp(a.throttle + input.throttle * THROTTLE_RATE * dt, 0, 1);
  const thrust = a.throttle * THRUST;
  const drag = a.speed * a.speed * DRAG + (a.grounded ? ROLLING : 0);
  // gravity along the flight path: climbing costs speed, diving gains it
  const slope = a.grounded ? 0 : -G * Math.sin(a.pitch);
  a.speed = Math.max(0, a.speed + (thrust - drag + slope) * dt);
  if (a.speed < 0.05 && a.throttle === 0) a.speed = 0;

  if (a.grounded) {
    // steering on the ground with the rudder (and the roll keys), nose held level until flying speed
    // D (roll right) steers right on the ground, as it banks right in the air (heading: positive is left)
    a.heading += (input.yaw - input.roll * 0.5) * 0.5 * dt * Math.min(1, a.speed / 10);
    a.roll = 0;
    const canFly = a.speed >= LIFT_OFF;
    a.pitch = canFly ? clamp(a.pitch + input.pitch * PITCH_RATE * dt, 0, MAX_PITCH) : 0;
    a.x += -Math.sin(a.heading) * a.speed * dt;
    a.z += -Math.cos(a.heading) * a.speed * dt;
    const g = ground(a.x, a.z) + GEAR;
    if (canFly && a.pitch > 0.05) {
      a.grounded = false;
      a.y = g + 0.1;
      return "takeoff";
    }
    a.y = g;
    a.climb = 0;
    return undefined;
  }

  // in the air: roll and pitch from the stick, the wings level themselves gently when let go
  a.roll = clamp(a.roll + (input.roll ? input.roll * ROLL_RATE * dt : -a.roll * 0.6 * dt), -MAX_ROLL, MAX_ROLL);
  // let go of the stick and the nose eases back to a gentle climb, as a trimmed aircraft does
  a.pitch = clamp(a.pitch + (input.pitch ? input.pitch * PITCH_RATE * dt : (TRIM - a.pitch) * 0.5 * dt), -MAX_PITCH, MAX_PITCH);
  // a banked aircraft turns (a coordinated turn), plus a little rudder
  const turn = (G * Math.tan(a.roll)) / Math.max(a.speed, 10);
  a.heading += (-turn + input.yaw * YAW_RATE) * dt;
  // too slow to fly: the nose drops and it sinks
  const stalled = a.speed < STALL;
  if (stalled) a.pitch = Math.max(-MAX_PITCH, a.pitch - 0.5 * dt);
  const sink = stalled ? (STALL - a.speed) * 1.2 : 0;
  a.climb = a.speed * Math.sin(a.pitch) * Math.cos(a.roll) - sink;
  const along = a.speed * Math.cos(a.pitch);
  a.x += -Math.sin(a.heading) * along * dt;
  a.z += -Math.cos(a.heading) * along * dt;
  a.y += a.climb * dt;

  const g = ground(a.x, a.z) + GEAR;
  if (a.y <= g) {
    // flown into rising ground (a hillside, a building) rather than settling onto it
    const intoTerrain = g - a.y > 1.5;
    a.y = g;
    // a landing: gently down, wings level, nose not buried; anything else is a crash
    if (!intoTerrain && a.climb >= -LAND_SINK && Math.abs(a.roll) < LAND_ROLL && a.pitch > -0.15) {
      a.grounded = true;
      a.pitch = 0;
      a.roll = 0;
      a.climb = 0;
      return "landed";
    }
    a.wrecked = true;
    a.speed = 0;
    return "crash";
  }
  return undefined;
}
