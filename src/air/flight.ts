import { powered } from "../game/fuel";
/**
 * A light aircraft you fly: throttle, pitch, roll and a little rudder. Arcade physics, but honest enough
 * to feel like flying: it needs speed to fly, banks to turn, stalls when slow, and only a gentle,
 * wings-level touchdown counts as a landing.
 */

import * as THREE from "three";
import { burnNitrous } from "../player/car";
import { engineCount } from "./birds";
import { AIRCRAFT, type AircraftKind } from "./types";

export type Aircraft = {
  /** What kind it is (its size and performance). */
  kind: AircraftKind;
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
  /** The nitrous tank, 0 to 1 (unset full), and whether it's burning (car.ts burnNitrous). */
  fuel?: number;
  unlimitedFuel?: boolean;
  nitrous?: number;
  boosting?: boolean;
  /** Indestructible (God Mode's "vehicles are indestructible"): it bumps down, stops at a wall, floats. */
  unbreakable?: boolean;
  /**
   * Its attitude in the air, whole (x, y, z, w): nothing stops it looping or rolling right round. Heading,
   * pitch and roll are read back from it each step (Euler YXZ), for everything else. Unset on the ground.
   */
  q?: [number, number, number, number];
  /** A jump jet's climb on its nozzles, m/s up (the rest of its climb is its wings'): see AircraftType.hover. */
  jetborne?: number;
  /** Its gear tucked away (less drag; touching down without it is a belly landing). Never the light aircraft's. */
  gearUp?: boolean;
  /**
   * A jump jet's mode: "hover" (unset), its nozzles down, hanging and moving off like a helicopter; or "jet",
   * its nozzles aft, flying (and stalling, and needing a runway) like any jet.
   */
  vtol?: "hover" | "jet";
  /**
   * A jump jet switched to jet mode in the air too slow to fly on its wings: going over, its nozzles swinging
   * aft only as it gathers speed (a Harrier's transition), until it's fast enough to lift off. Cleared then.
   */
  converting?: boolean;
  /** Its engines' power, times (God Mode's "vehicle power"): unset 1. */
  power?: number;
  /** Falling, its wings not holding it up: m/s down, besides its own flight along its nose. */
  fall?: number;
  /** Well and truly stalled: the air's come off its wings, and isn't back till it's faster than it stalled at. */
  stalled?: boolean;
  caught?: boolean;
  failed?: number;
  /** Leaning into a turn on the arrow keys, or coming level out of one: quicker about it than the stick let go. */
  leaning?: boolean;
};

/** The gear up or down (G, or X on a controller): what happened, for saying so. */
export function toggleGear(a: Aircraft): "up" | "down" | "fixed" | "grounded" {
  if ((a.kind ?? "light") === "light") return "fixed";
  if (a.grounded) return "grounded";
  a.gearUp = !a.gearUp;
  return a.gearUp ? "up" : "down";
}

/** What's said when the gear's switched (both games). */
export const GEAR_SAID: Record<ReturnType<typeof toggleGear>, string> = {
  up: "Gear up",
  down: "Gear down",
  fixed: "Fixed gear",
  grounded: "Not on the ground",
};

/** What's said when a jump jet's mode is switched (both games). */
export const VTOL_SAID: Record<"hover" | "jet", string> = {
  hover: "Hover mode",
  jet: "Jet mode",
};

/** A jump jet's mode switched (T, or RB on a controller): the new mode, or undefined for any other aircraft. */
export function toggleVtol(a: Aircraft): "hover" | "jet" | undefined {
  if (!AIRCRAFT[a.kind ?? "light"].hover) return undefined;
  a.vtol = a.vtol === "jet" ? "hover" : "jet";
  // (switched in the hover, or anything short of flying speed: it goes over rather than dropping out of the sky)
  a.converting = a.vtol === "jet" && !a.grounded && a.speed < AIRCRAFT[a.kind ?? "light"].liftOff;
  return a.vtol;
}

const Q = new THREE.Quaternion(), R = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, "YXZ"), V = new THREE.Vector3(), W = new THREE.Vector3();
const X_AXIS = new THREE.Vector3(1, 0, 0), Y_AXIS = new THREE.Vector3(0, 1, 0), Z_AXIS = new THREE.Vector3(0, 0, 1);

/** Its attitude as a quaternion: the one it holds in the air, else made from its heading, pitch and roll. */
function orientation(a: Aircraft, out = new THREE.Quaternion()): THREE.Quaternion {
  if (a.q) return out.set(a.q[0], a.q[1], a.q[2], a.q[3]);
  return out.setFromEuler(E.set(a.pitch, a.heading, -a.roll, "YXZ"));
}

/** Which way its nose and its roof point (unit vectors, y up): for the camera, and for checking. */
export function attitude(a: Aircraft): { forward: THREE.Vector3; up: THREE.Vector3 } {
  const q = orientation(a);
  return { forward: new THREE.Vector3(0, 0, -1).applyQuaternion(q), up: new THREE.Vector3(0, 1, 0).applyQuaternion(q) };
}

/** Each -1 to 1 (throttle: up/down change; the rest held deflections). */
/** A stick this close to the middle is let go (a stick at rest, or controls easing back, are never quite 0). */
const HANDS_OFF = 0.03;

/**
 * `nitro`: Shift held (L3 on a controller), burning nitrous (car.ts burnNitrous) for more thrust. `turn` (right
 * positive) and `tilt` (nose up positive): the arrow keys, turning it as they turn you on foot, at their own rates
 * (types.ts arrowTurn, arrowTilt).
 */
export type FlightInput = { throttle: number; pitch: number; roll: number; yaw: number; nitro?: boolean; turn?: number; tilt?: number };

// each kind's thrust, drag, take-off and stalling speeds, rates and size: see types.ts
const G = 9.8;
const LAND_SINK = 4; // m/s down at most for a landing
const LAND_ROLL = 0.35;
const THROTTLE_RATE = 1.2; // per second
const HOVER_THROTTLE = 0.6; // and hovering on it, finer
const BANKED = 2; // a banked turn, times as tight as its wings alone would pull it round
const TAXI = 0.9; // rad/s: steering on the ground with the rudder and the roll keys (half of it), rolling along
const TRIM = 0.04; // radians: hands off, it settles into this gentle climb
const REVERSE = 3; // m/s at most backing up on the ground (stopped, throttle closed, S held)
const REVERSE_ACCEL = 1; // m/s²
const NOZZLES_DOWN = 0.6; // a jump jet's throttle, on the ground, past which its nozzles turn down to lift it
const JETBORNE_DAMP = 0.8; // per second: the air holding back its climb or fall on its nozzles
const GEAR_UP_DRAG = 0.8; // the drag with the gear tucked away, of what it is with it down
const HOVER_DRAG = 0.3; // per second: the air slowing a hovering jump jet (its top speed tipped over, about 25 m/s)
const CONVERT_DOWN = 0.8; // going over to jet mode, the nozzles' share at a standstill (the rest pushes it off)
const HOVER_TILT = 0.5; // radians: as far as the stick tips a hovering jump jet
const LEAN = 0.7; // the arrow keys' bank in a turn, of the most it holds (maxRoll)
const LEAN_HOVER = 0.25; // radians: and hovering
const LEAN_RATE = 3.5; // per second: into the turn, and level again out of it
const STALL_DEEP = 0.85; // of its stalling speed: under it the wings let go altogether (half what lift's left)
const STALL_OUT = 1.45;
const STEEPEST = 0.42; // radians short of straight down the nose falls to // and over this they've taken hold again
const FALL_DRAG = 0.1; // per second: the air holding back its fall
const CATCH = 1.3; // per second: its wings, flying again, catching it
const ARROW_STEER = 0.6; // rad/s: the arrow keys' steering on the ground

export function newAircraft(x: number, y: number, z: number, ground: (x: number, z: number) => number, heading = 0, kind: AircraftKind = "light"): Aircraft {
  return { kind, x, y: Math.max(y, ground(x, z) + AIRCRAFT[kind].gear), z, heading, pitch: 0, roll: 0, speed: 0, throttle: 0, grounded: true, wrecked: false, climb: 0 };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** How far a jump jet's nozzles are turned down, 0 (aft) to 1 (straight down); 0 for any other kind. */
export function nozzlesDown(a: Aircraft): number {
  const t = AIRCRAFT[a.kind ?? "light"];
  if (a.failed || !t.hover || (a.grounded && (a.vtol === "jet" || a.throttle < NOZZLES_DOWN))) return 0;
  // going over to jet mode: most of the way down at a standstill, aft by flying speed
  if (a.vtol === "jet") return a.converting ? clamp(CONVERT_DOWN * (1 - a.speed / t.liftOff), 0, 1) : 0;
  return 1;
}

/** Advance `dt` seconds. Returns "takeoff", "landed" or "crash" when one happens. */
export function stepAircraft(a: Aircraft, input: FlightInput, dt: number, ground: (x: number, z: number) => number): "takeoff" | "landed" | "crash" | undefined {
  if (a.wrecked || a.caught || dt <= 0) return undefined;
  const { thrust: THRUST, drag: DRAG, rolling: ROLLING, brake: BRAKE, liftOff: LIFT_OFF, stall: STALL, rollRate: ROLL_RATE, maxRoll: MAX_ROLL, pitchRate: PITCH_RATE, maxPitch: MAX_PITCH, yawRate: YAW_RATE, gear: GEAR, arrowTurn: ARROW_TURN, arrowTilt: ARROW_TILT } =
    AIRCRAFT[a.kind ?? "light"];
  const right = input.turn ?? 0, tilt = input.pitch * PITCH_RATE + (input.tilt ?? 0) * ARROW_TILT;
  const remaining = 1 - (a.failed ?? 0) / engineCount(a);
  const HOVER = remaining * (AIRCRAFT[a.kind ?? "light"].hover ?? 0) * (a.power ?? 1);
  a.throttle = clamp(a.throttle + input.throttle * (!a.grounded && nozzlesDown(a) > 0 ? HOVER_THROTTLE : THROTTLE_RATE) * dt, 0, 1);
  const fuelled = powered(a,a.throttle || (a.grounded && input.throttle<0 && a.speed<.3 ? .2 : 0),dt,30);
  if (!fuelled || remaining <= 0) a.throttle = 0;
  // (on the ground the arrow keys point it where you want: from a standstill too, and gently at speed)
  if (a.grounded) a.heading -= right * ARROW_STEER * clamp(Math.abs(a.speed) / 4, 0.35, 1) * Math.min(1, 15 / Math.max(1, Math.abs(a.speed))) * dt;
  // on the ground, stopped with the throttle closed, holding it back backs you up (out of a stand, or
  // round to face the runway); let go and it stops
  if (a.grounded && a.throttle === 0 && (a.speed < 0 || (a.speed < 0.3 && input.throttle < 0))) {
    a.speed = remaining > 0 && fuelled && input.throttle < 0 ? Math.max(-REVERSE, Math.min(0, a.speed) - REVERSE_ACCEL * dt) : Math.min(0, a.speed + 2 * REVERSE_ACCEL * dt);
    a.heading += (input.yaw - (Math.abs(input.roll) > HANDS_OFF ? input.roll : 0) * 0.5) * 0.5 * dt * (a.speed / 10);
    a.roll = 0;
    a.pitch = 0;
    a.q = undefined;
    a.x += -Math.sin(a.heading) * a.speed * dt;
    a.z += -Math.cos(a.heading) * a.speed * dt;
    a.y = ground(a.x, a.z) + GEAR;
    a.climb = 0;
    return undefined;
  }
  // a jump jet's nozzles turn down as it slows (on the ground only once it's opened up to lift off: below
  // that it taxis on them as any jet): `down` is the share of its thrust pushing up, not along
  if (a.converting && (a.grounded || a.speed >= LIFT_OFF)) a.converting = undefined; // (over: a jet now)
  const down = nozzlesDown(a);
  const boost = burnNitrous(a, !!input.nitro && a.throttle > 0, dt);
  // (tipped nose down in the hover, its nozzles' push leans forwards: that's how it gets going)
  // (God Mode's extra power makes it faster, not weightless: the steeper the climb the less of it there is, so any
  // aircraft pulled up far enough still slows, stalls and falls)
  const power = 1 + ((a.power ?? 1) - 1) * (a.grounded || (a.power ?? 1) < 1 ? 1 : a.stalled ? 0 : (1 - Math.max(0, Math.sin(a.pitch))) ** 2);
  const thrust = remaining * a.throttle * (THRUST * power * (1 - down) + HOVER * down * Math.max(0, -Math.sin(a.pitch))) * boost;
  // on the ground with the throttle closed, holding it back (S) is the brakes
  const braking = a.grounded && a.throttle === 0 && input.throttle < 0 ? BRAKE : 0;
  // (the gear tucked away: cleaner through the air; hovering, the air holds it back as it would a helicopter)
  const drag = a.speed * a.speed * DRAG * (a.gearUp ? GEAR_UP_DRAG : 1) + (a.grounded ? ROLLING + braking : 0) + (!a.grounded && down > 0 ? HOVER_DRAG * down * a.speed : 0);
  // gravity along the flight path: climbing costs speed, diving gains it
  const slope = a.grounded ? 0 : -G * Math.sin(a.pitch);
  a.speed = Math.max(0, a.speed + (thrust - drag + slope) * dt);
  if (a.speed < 0.05 && a.throttle === 0) a.speed = 0;

  if (a.grounded) {
    // steering on the ground with the rudder (and the roll keys), nose held level until flying speed
    // D (roll right) steers right on the ground, as it banks right in the air (heading: positive is left)
    a.heading += (input.yaw - (Math.abs(input.roll) > HANDS_OFF ? input.roll : 0) * 0.5) * TAXI * dt * Math.min(1, a.speed / 5);
    a.roll = 0;
    a.q = undefined;
    const canFly = a.speed >= LIFT_OFF;
    a.pitch = canFly ? clamp(a.pitch + tilt * dt, 0, MAX_PITCH) : 0;
    a.x += -Math.sin(a.heading) * a.speed * dt;
    a.z += -Math.cos(a.heading) * a.speed * dt;
    const g = ground(a.x, a.z) + GEAR;
    if (down > 0 && a.throttle * HOVER > G * 1.05) {
      // a jump jet, opened up: straight up off the ground on its nozzles
      a.grounded = false;
      a.y = g + 0.1;
      a.jetborne = 0;
      return "takeoff";
    }
    if (canFly && a.pitch > 0.05) {
      a.grounded = false;
      a.y = g + 0.1;
      return "takeoff";
    }
    a.y = g;
    a.climb = 0;
    return undefined;
  }

  // in the air: the stick turns it about its own axes, all the way round if held (loops, rolls). Let go
  // about level and it settles, as a trimmed aircraft does (wings level, a gentle climb); let go upside
  // down, or nose high, and it holds where it is
  const q = orientation(a, Q);
  // its wings carry its weight by the square of its speed; what they don't carry falls
  // A loaded turn raises the minimum flying speed. Release back pressure and
  // unload the wings before pulling out, even when boost has restored speed.
  const load = Math.min(1.8, 1 / Math.max(0.5, Math.abs(Math.cos(a.roll))));
  const minimum = STALL * Math.sqrt(load);
  const wing = Math.min(1, (a.speed / minimum) ** 2);
  const unloaded = a.pitch < 0.12 && Math.abs(a.roll) < 1.05 && tilt < 0.12;
  if (down > 0 || (unloaded && a.speed > STALL * STALL_OUT)) a.stalled = undefined;
  else if (a.speed < minimum * STALL_DEEP) a.stalled = true;
  const lift = down > 0 ? 1 : a.stalled ? wing * 0.5 : wing; // (a jump jet in the hover is on its nozzles instead)
  const stalling = lift < 1;
  // (nothing for the controls to bite on: they can't hold its nose up)
  const bite = stalling ? 0.2 + 0.6 * lift : 1;
  const rolling = Math.abs(input.roll) > HANDS_OFF, pitching = Math.abs(input.pitch) > HANDS_OFF || !!input.tilt;
  const upright = Math.abs(a.roll) < MAX_ROLL && a.pitch < MAX_PITCH + 0.3 && a.pitch > -1.3; // (let go in a dive, it eases out of it)
  // (the arrow keys lean it into the turn, and it comes level as quickly when they're let go)
  if (rolling || !upright) a.leaning = undefined;
  else if (right) a.leaning = true;
  else if (Math.abs(a.roll) < 0.01) a.leaning = undefined;
  const lean = right * (down > 0 ? LEAN_HOVER : LEAN * MAX_ROLL), level = (a.leaning ? LEAN_RATE : 0.6) * dt;
  if (!rolling && !pitching && upright) {
    // (the old easing, about level: on the angles, then made whole again)
    a.roll += (lean - a.roll) * level;
    if (!stalling) a.pitch += (TRIM - a.pitch) * 0.5 * dt;
    q.setFromEuler(E.set(a.pitch, a.heading, -a.roll, "YXZ"));
  } else {
    if (pitching) q.multiply(R.setFromAxisAngle(X_AXIS, tilt * (tilt > 0 ? bite : 1) * dt));
    if (rolling) q.multiply(R.setFromAxisAngle(Z_AXIS, -input.roll * ROLL_RATE * bite * dt));
    if (!rolling && upright) q.multiply(R.setFromAxisAngle(Z_AXIS, (a.roll - lean) * level)); // (wings levelling, nose held)
  }
  // a little rudder about its own vertical, and a banked aircraft turns (a coordinated turn: the lift tilted)
  q.multiply(R.setFromAxisAngle(Y_AXIS, input.yaw * YAW_RATE * dt));
  // (on the arrow keys at their own rate: half of it at once, the rest as it leans)
  const turn = right
    ? right * ARROW_TURN * bite * (a.leaning && lean ? 0.5 + 0.5 * clamp(a.roll / lean, 0, 1) : 1)
    : (BANKED * G * Math.sin(a.roll) * Math.cos(a.pitch)) / Math.max(a.speed, 10);
  q.premultiply(R.setFromAxisAngle(Y_AXIS, -turn * dt));
  if (down > 0) {
    // the hover: tipped no further than HOVER_TILT either way, so it never flips
    E.setFromQuaternion(q, "YXZ");
    if (Math.abs(E.x) > HOVER_TILT || Math.abs(E.z) > HOVER_TILT) q.setFromEuler(E.set(clamp(E.x, -HOVER_TILT, HOVER_TILT), E.y, clamp(E.z, -HOVER_TILT, HOVER_TILT), "YXZ"));
  }
  if (stalling) {
    // too slow to fly: the nose falls towards the ground, whichever way up it is, and a wing drops with it
    const nose = V.set(0, 0, -1).applyQuaternion(q);
    const over = Math.max(0, Math.acos(clamp(-nose.y, -1, 1)) - STEEPEST); // (from nearly straight down)
    const about = W.set(nose.z, 0, -nose.x); // (across the nose, level: turning about it lowers it)
    if (about.lengthSq() < 1e-4) about.set(-1, 0, 0).applyQuaternion(q); // (straight up: over on its back or its belly)
    q.premultiply(R.setFromAxisAngle(about.normalize(), Math.min(over, 1.4 * (1 - lift) * dt)));
    if (a.stalled && !rolling) q.multiply(R.setFromAxisAngle(Z_AXIS, (a.roll < 0 ? 1 : -1) * 0.35 * (1 - lift) * dt));
  }
  q.normalize();
  a.q = [q.x, q.y, q.z, q.w];
  E.setFromQuaternion(q, "YXZ");
  a.heading = E.y;
  a.pitch = E.x;
  a.roll = -E.z;
  a.fall = Math.max(0, (a.fall ?? 0) + (stalling ? G * (1 - lift) - FALL_DRAG * (a.fall ?? 0) : -CATCH * (a.fall ?? 0)) * dt);
  const f = V.set(0, 0, -1).applyQuaternion(q);
  // a jump jet: its nozzles bear the share of its weight its wings don't (all of it, stopped), damped
  if (HOVER) a.jetborne = (a.jetborne ?? 0) + (down * (a.throttle * HOVER * Math.cos(a.pitch) * Math.cos(a.roll) - G) - JETBORNE_DAMP * (a.jetborne ?? 0)) * dt;
  // (hovering, it moves level along its heading, up and down on its nozzles alone, as a helicopter does)
  if (down > 0) f.set(-Math.sin(a.heading), 0, -Math.cos(a.heading));
  a.climb = a.speed * f.y - a.fall + (a.jetborne ?? 0);
  const groundBefore = ground(a.x, a.z) + GEAR;
  a.x += f.x * a.speed * dt;
  a.z += f.z * a.speed * dt;
  a.y += a.climb * dt;

  const g = ground(a.x, a.z) + GEAR;
  if (a.y <= g) {
    // how fast it came down onto the ground relative to the ground itself: its own sink, plus the ground
    // rising to meet it (flown level into a hillside, the ground comes up at it as fast as it flies), so a
    // landing is judged the same at any frame rate
    const closing = a.climb - (g - groundBefore) / Math.max(dt, 1e-6);
    a.y = g;
    // a landing: gently down, wings level, nose not buried; anything else is a crash
    if (closing >= -LAND_SINK && Math.abs(a.roll) < LAND_ROLL && a.pitch > -0.15 && !a.gearUp) {
      a.grounded = true;
      a.pitch = 0;
      a.roll = 0;
      a.q = undefined;
      a.climb = 0;
      a.jetborne = a.fall = a.stalled = undefined;
      return "landed";
    }
    if (a.unbreakable) {
      // indestructible: down on its wheels however it came, a good deal slower, and nothing broken
      a.grounded = true;
      a.pitch = 0;
      a.roll = 0;
      a.q = undefined;
      a.climb = 0;
      a.jetborne = a.fall = a.stalled = undefined;
      a.gearUp = false; // (on its wheels: the gear's down again)
      a.speed *= 0.3;
      return undefined;
    }
    a.wrecked = true;
    a.speed = 0;
    return "crash";
  }
  return undefined;
}

/**
 * What a step met besides the ground, the same in both games: `into` where it's pushed clear to, if it was
 * flown into a building or the castle below its top; `wet` if it's over water. Into a building is a crash,
 * except slowly on the ground (it stops against it); touching down on water, or rolling onto it, is ditching. An indestructible one
 * stops against the wall and floats. Returns the step's event, "crash" if this wrecked it.
 */
export function meetObstacles(a: Aircraft, ev: ReturnType<typeof stepAircraft>, into: { x: number; z: number } | undefined, wet: boolean): ReturnType<typeof stepAircraft> {
  if (into && !a.wrecked) {
    if ((a.grounded && a.speed < 12) || a.unbreakable) {
      a.x = into.x;
      a.z = into.z;
      a.speed = 0;
    } else {
      a.wrecked = true;
      return "crash";
    }
  }
  // (down on water, by landing there or rolling onto it: ditched)
  if ((ev === "landed" || a.grounded) && wet && !a.unbreakable) {
    a.wrecked = true;
    return "crash";
  }
  return ev;
}

/**
 * The chase camera's up: the sky's (square to the nose), tilted a quarter of the way to the aircraft's roof
 * with the bank (as it always was), and wholly the roof as the nose nears the vertical (a loop), where the
 * sky's up would lie along the line the camera looks: no flip at the top of a loop. Always square to the nose.
 */
export function chaseUp(a: Aircraft): THREE.Vector3 {
  const { forward, up } = attitude(a);
  const sky = new THREE.Vector3(0, 1, 0).addScaledVector(forward, -forward.y); // (the sky's up, square to the nose)
  const level = sky.length();
  const k = 0.25 + 0.75 * Math.min(1, Math.max(0, (0.45 - level) / 0.3));
  if (level > 1e-6) sky.divideScalar(level);
  const out = sky.multiplyScalar(1 - k).addScaledVector(up, k);
  return out.lengthSq() > 1e-6 ? out.normalize() : up;
}
