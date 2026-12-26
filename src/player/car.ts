import { powered } from "../game/fuel";
/**
 * A small car driven over the terrain.
 *
 * This is a simple model, not a physics engine: a bicycle model for steering,
 * engine, brakes, drag and rolling resistance along the heading, gravity along
 * the slope under the wheels, and the body resting on the ground at its four
 * wheels. Where the ground falls away faster than gravity can pull the car
 * down (a crest taken fast, a cliff edge, a wall) it leaves the ground and
 * flies on its own momentum until it lands. Heading 0 faces north (-Z);
 * positive heading turns left.
 */
export type Car = {
  x: number;
  z: number;
  /** Height of the ground under the middle of the car. */
  y: number;
  heading: number;
  /** Metres per second along the heading; negative in reverse. */
  speed: number;
  /** Front wheels' angle, radians; positive is left. */
  steerAngle: number;
  /** Nose up is positive. */
  pitch: number;
  /** Left side up is positive. */
  roll: number;
  /** Metres per second upwards. */
  vy: number;
  /** In the air: off a crest, a cliff or a wall. */
  airborne: boolean;
  /**
   * The ground's vertical acceleration under the car (m/s², smoothed over LIFT_TIME): when it's below -g
   * the ground is curving away faster than the car can fall, and it leaves the ground. Unset: just put down.
   */
  lift?: number;
  /** How hard it last came down, metres per second; the game reads it and sets it back to 0. */
  impact: number;
  /** Metres per second sideways (positive to the right): how far it is sliding rather than rolling. */
  slip: number;
  /** The body leaning on its springs: out of a corner (radians, right side down positive) and nose down under braking (negative). */
  lean: number;
  dive: number;
  /** How battered it is, 0 (as new) to 100 (wrecked: it won't go). */
  damage: number;
  /** The hardest it hit something solid since the game last looked, m/s; the game reads it and sets it back to 0. */
  crash: number;
  contact?: {x:number; y:number; z:number};
  /** Engine power, times stock (God mode); top speed rises with it. */
  tune?: number;
  /** A hard limit on speed (a bicycle's legs), metres a second. */
  topSpeed?: number;
  /** The nitrous tank, 0 (empty) to 1 (full; unset is full). */
  fuel?: number;
  pedal?: boolean;
  unlimitedFuel?: boolean;
  nitrous?: number;
  /** Burning nitrous this step (for the flame at the exhaust and the gauge). */
  boosting?: boolean;
};

const SAFE_HIT = 3; // m/s: bumps below this leave no mark
const WRECKED = 100;

/** Damage done by hitting something at `speed` m/s: nothing for a bump, rising faster than the speed, a wreck at about 30 m/s. */
export function crashDamage(speed: number): number {
  const over = Math.max(0, speed - SAFE_HIT);
  return Math.min(WRECKED, 1.1 * over ** 1.5);
}

/** Share of the engine's power left after `damage`: all of it until half-wrecked, then falling away, nothing when wrecked. */
export function enginePower(damage: number): number {
  if (damage >= WRECKED) return 0;
  return 1 - Math.max(0, damage - 50) / 80;
}
/** `nitro`: Shift held (L3 on a controller), burning nitrous for more power while there's any in the tank. */
export type CarInput = { throttle: number; steer: number; handbrake: boolean; nitro?: boolean };

/**
 * Nitrous, from a tank (`v.nitrous`, 0 to 1, unset full) the same in every vehicle: burnt while `want`ed (Shift
 * held, foot down) and there's any, at NITRO_BURN a second; filling again at NITRO_FILL while it isn't; run dry, it
 * waits for NITRO_RELIGHT of a tank before it burns again (not a sputter of each drop as it fills). Sets
 * `v.boosting`; returns the power's multiplier (NITRO while it burns, else 1).
 */
export function burnNitrous(v: { nitrous?: number; boosting?: boolean }, want: boolean, dt: number): number {
  const tank = v.nitrous ?? 1;
  v.boosting = want && tank > 0 && (!!v.boosting || tank >= NITRO_RELIGHT);
  v.nitrous = v.boosting ? Math.max(0, tank - NITRO_BURN * dt) : Math.min(1, tank + NITRO_FILL * dt);
  return v.boosting ? NITRO : 1;
}

/** The nitrous gauge, for the vehicle line under the place name: how full the tank is (`t` translates its word). */
export function nitrousText(v: { nitrous?: number }, t: (s: string) => string): string {
  return ` · ${t("nitrous")} ${Math.round((v.nitrous ?? 1) * 100)}%`;
}

/** Nitrous: the engine's power times this while it burns, and a bicycle's limit times NITRO_TOP. */
export const NITRO = 2.4;
const NITRO_TOP = 1.5;
const NITRO_BURN = 1 / 6; // of a full tank a second: 6 s of it
const NITRO_FILL = 1 / 15; // a second, while it isn't burning: full again in 15 s
const NITRO_RELIGHT = 0.2; // of a tank, before it burns again once run dry

/** What the wheels are on: tyre grip (friction coefficient) and rolling resistance in m/s². */
export type Surface = { grip: number; rolling: number };
export const ROAD_SURFACE: Surface = { grip: 0.9, rolling: 0.25 };
/** Grass, mud and rough ground: half the grip and much more drag. */
export const GROUND_SURFACE: Surface = { grip: 0.45, rolling: 1.2 };

/** Metres: how wide a car is, for keeping clear of walls. */
export const CAR_RADIUS = 1.15;
/** Metres the camera trails the car. */
export const CHASE_DISTANCE = 11; // (6.5 was close enough that the bonnet hid the road ahead; 9.5 the 2.9 m car)
export const WHEELBASE = 2.43; // metres: a small hatchback, a Micra's
export const TRACK = 1.47;
const ENGINE = 5.2; // metres per second squared in low gear: enough to pull up a 45% hill
// Above about 25 mph the engine's power, not its low gearing, is the limit, so
// acceleration falls away as speed rises: about 8 s to 60 mph, 90 mph flat out.
const POWER = 66; // watts per kilogram
const REVERSE_ENGINE = 3.0;
const BIKE_REVERSE = 1.5; // m/s: walking a bicycle backwards
const MAX_REVERSE = 8.0; // metres per second
const BRAKE = 9.0;
const HANDBRAKE = 12.0;
const DRAG = 0.00086; // air drag per (m/s) squared: with POWER, top speed is about 40 m/s (90 mph)
const GRAVITY = 9.81;
const MAX_STEER = 0.6; // radians at a standstill
const STEER_FADE = 14; // metres per second at which the lock has halved
const STEER_RATE = 5; // radians per second the wheels can turn
const TYRES = 1.35; // the tyres hold this much better sideways than the ground alone would: it turns in when asked
const STILL = 1e-3;
const CLIFF = 0.87; // radians (50 degrees): a face this steep stops the car like a wall
const LIFT_TIME = 0.1; // seconds the ground's curve is smoothed over (the springs: a kink between two of its triangles doesn't throw the car)
const LAND_LOSS = 0.04; // share of speed lost per m/s of landing impact, up to half
const LOOSE = 0.6; // grip below this is loose ground: grass, mud, gravel
const REAR_HANDBRAKE = 0.28; // share of the rear tyres' sideways grip left with the handbrake on
const SCRUB = 0.35; // per second: speed a sliding car loses to its tyres scrubbing sideways
const LEAN_PER_G = 0.05; // radians the body leans per g of cornering
const DIVE_PER_G = 0.035; // radians the nose dips per g of braking
const SPRING = 8; // per second: how quickly the body settles to its lean

export function newCar(x: number, z: number, heading: number): Car {
  return { x, z, y: 0, heading, speed: 0, steerAngle: 0, pitch: 0, roll: 0, vy: 0, airborne: false, impact: 0, slip: 0, lean: 0, dive: 0, damage: 0, crash: 0 };
}

/** Height of the ground under the car: the average under its four wheels. */
function groundUnder(car: Car, ground: (x: number, z: number) => number): number {
  const fx = -Math.sin(car.heading);
  const fz = -Math.cos(car.heading);
  const rx = Math.cos(car.heading);
  const rz = -Math.sin(car.heading);
  const hw = WHEELBASE / 2;
  const ht = TRACK / 2;
  let sum = 0;
  for (const [a, b] of [[hw, -ht], [hw, ht], [-hw, -ht], [-hw, ht]]) sum += ground(car.x + fx * a + rx * b, car.z + fz * a + rz * b);
  return sum / 4;
}

function settle(car: Car, ground: (x: number, z: number) => number): void {
  const fx = -Math.sin(car.heading);
  const fz = -Math.cos(car.heading);
  const rx = Math.cos(car.heading);
  const rz = -Math.sin(car.heading);
  const hw = WHEELBASE / 2;
  const ht = TRACK / 2;
  const at = (a: number, b: number) => ground(car.x + fx * a + rx * b, car.z + fz * a + rz * b);
  const fl = at(hw, -ht);
  const fr = at(hw, ht);
  const rl = at(-hw, -ht);
  const rr = at(-hw, ht);
  car.y = (fl + fr + rl + rr) / 4;
  car.pitch = Math.atan2((fl + fr - rl - rr) / 2, WHEELBASE);
  car.roll = Math.atan2((fl + rl - fr - rr) / 2, TRACK);
}

export function stepCar(
  car: Car,
  input: CarInput,
  dt: number,
  ground: (x: number, z: number) => number,
  surfaceAt: (x: number, z: number) => Surface = () => ROAD_SURFACE,
): void {
  if (dt <= 0) {
    settle(car, ground); // just put down: sit it on the ground, nothing more (no time has passed to move or lean)
    return;
  }
  if (car.airborne) return fly(car, dt, ground);
  const speedAtStart = car.speed;
  const yBefore = car.y;
  settle(car, ground);
  if (Math.abs(car.y - yBefore) > 0.5) (car.vy = 0), (car.lift = undefined); // put down somewhere new, not driven there
  const surface = surfaceAt(car.x, car.z);
  // nitrous: burnt with your foot down and Shift held (burnNitrous)
  // (not rolling backwards with your foot on the gas: that's the brake)
  const driving = input.throttle * car.speed >= 0 || Math.abs(car.speed) < STILL;
  const power = powered(car, driving && !input.handbrake ? Math.abs(input.throttle) * (input.nitro ? 1.3 : 1) : 0, dt, 20);
  const nitro = burnNitrous(car, power && !!input.nitro && input.throttle > 0 && !input.handbrake && car.speed >= -STILL, dt);
  // The tyres can push, brake or hold with no more than their grip on this slope.
  const traction = surface.grip * GRAVITY * Math.cos(car.pitch);

  // What pushes the car along its heading: the engine or brakes, and the slope.
  let drive = 0;
  let braking = input.handbrake ? HANDBRAKE : 0;
  if (!input.handbrake) {
    if (input.throttle > 0) {
      if (car.speed < -STILL) {
        braking += BRAKE * input.throttle; // rolling backwards: W is the brake first
      } else {
        const tune = power ? (car.tune ?? 1) * nitro : 0;
        const pull = Math.min(ENGINE * tune, (POWER * tune) / Math.max(Math.abs(car.speed), 1e-6)) * enginePower(car.damage);
        drive = Math.min(pull * input.throttle, traction);
      }
    } else if (input.throttle < 0) {
      if (car.speed > STILL) braking += BRAKE * -input.throttle;
      else if (power && car.speed > -((car.tune ?? 1) < 1 ? BIKE_REVERSE : MAX_REVERSE)) drive = -Math.min(REVERSE_ENGINE * Math.min(1, car.tune ?? 1) * enginePower(car.damage) * -input.throttle, traction); // a bicycle backs up at a walk
    }
  }
  braking = Math.min(braking, traction);
  const push = drive - GRAVITY * Math.sin(car.pitch);
  const hold = surface.rolling + braking;
  const resist = hold + DRAG * car.speed * car.speed;

  if (car.speed === 0) {
    // at rest: it only moves off if the push beats what holds it
    if (Math.abs(push) > hold) car.speed = (push - Math.sign(push) * resist) * dt;
  } else {
    const next = car.speed + (push - Math.sign(car.speed) * resist) * dt;
    const stopped = next === 0 || Math.sign(next) !== Math.sign(car.speed);
    car.speed = stopped && Math.abs(push) <= hold ? 0 : next;
  }

  const lock = MAX_STEER / (1 + Math.abs(car.speed) / STEER_FADE);
  const target = -input.steer * lock;
  const turn = STEER_RATE * dt;
  car.steerAngle += Math.min(turn, Math.max(-turn, target - car.steerAngle));
  car.steerAngle = Math.min(lock, Math.max(-lock, car.steerAngle));

  const fromX = car.x;
  const fromZ = car.z;
  const fromY = car.y;
  const fromPitch = car.pitch;
  const speedBefore = speedAtStart;

  // Turning: the front tyres can only pull the car round as hard as their grip
  // allows (understeer past it); with the handbrake on the rear lets go and
  // the car rotates more freely (oversteer).
  const u = car.speed;
  const lateralGrip = surface.grip * GRAVITY * TYRES;
  let yawRate = (u / WHEELBASE) * Math.tan(car.steerAngle);
  const frontLimit = lateralGrip / Math.max(Math.abs(u), 1);
  const limit = input.handbrake ? frontLimit * 2.6 : frontLimit;
  yawRate = Math.max(-limit, Math.min(limit, yawRate));
  // the velocity stays where it was while the body turns; seen from the car
  // it now has a sideways part, which the rear tyres then work to cancel
  const fx0 = -Math.sin(car.heading);
  const fz0 = -Math.cos(car.heading);
  const vx = fx0 * u + Math.cos(car.heading) * car.slip;
  const vz = fz0 * u - Math.sin(car.heading) * car.slip;
  car.heading += yawRate * dt;
  const fx = -Math.sin(car.heading);
  const fz = -Math.cos(car.heading);
  const rx = Math.cos(car.heading);
  const rz = -Math.sin(car.heading);
  let along = vx * fx + vz * fz;
  let side = vx * rx + vz * rz;
  // on tarmac the rear holds a little better than the front (it runs wide, safely); on loose ground the rear lets go first
  const rearShare = surface.grip >= LOOSE ? 1.1 : 0.8;
  const rearGrip = lateralGrip * rearShare * (input.handbrake ? REAR_HANDBRAKE : 1) * dt;
  const sliding = Math.abs(side) > rearGrip;
  side = Math.sign(side) * Math.max(0, Math.abs(side) - rearGrip);
  if (sliding) along -= Math.sign(along) * Math.min(Math.abs(along), SCRUB * Math.abs(side) * dt * 10);
  car.speed = Math.abs(along) < STILL && Math.abs(side) < STILL ? 0 : along;
  const legs = car.topSpeed !== undefined ? car.topSpeed * (car.boosting ? NITRO_TOP : 1) : undefined;
  if (legs !== undefined && Math.abs(car.speed) > legs) car.speed = Math.sign(car.speed) * legs;
  car.slip = side;

  // the body on its springs: leaning out of the turn, nose dipping under braking
  const cornering = (u * yawRate) / GRAVITY;
  const braking_g = (car.speed - speedBefore) / dt / GRAVITY;
  const k = Math.min(1, SPRING * dt);
  car.lean += (cornering * LEAN_PER_G - car.lean) * k;
  car.dive += (Math.max(-1, Math.min(1, braking_g)) * DIVE_PER_G - car.dive) * k;

  // speed is along the slope; on the map the car covers less ground
  car.x += (fx * car.speed * Math.cos(car.pitch) + rx * car.slip) * dt;
  car.z += (fz * car.speed * Math.cos(car.pitch) + rz * car.slip) * dt;
  settle(car, ground);

  if (Math.abs(car.pitch) > CLIFF && car.speed * car.pitch > 0) {
    // drove at a face too steep to mount: it stops the car where it was
    car.x = fromX;
    car.z = fromZ;
    car.speed = 0;
    car.vy = 0;
    settle(car, ground);
    return;
  }

  // How fast is the ground under it falling away? Over a crest taken fast (the ground curving away faster
  // than the car falls: v²κ > g), or off an edge, its vertical acceleration is below -g: the car can't
  // follow it, and leaves the ground. Smoothed (the springs), so a kink between two of the ground's
  // triangles doesn't throw it; an edge or a real crest does.
  const vyGround = (car.y - fromY) / dt;
  const fresh = car.lift === undefined;
  const lift = fresh ? 0 : (car.lift! + ((vyGround - car.vy) / dt - car.lift!) * Math.min(1, dt / LIFT_TIME));
  if (!fresh && lift < -GRAVITY && Math.abs(car.speed) > 1) {
    car.airborne = true;
    car.lift = undefined;
    car.y = fromY + car.vy * dt - 0.5 * GRAVITY * dt * dt; // (where it would be, simply falling)
    car.vy -= GRAVITY * dt;
    car.pitch = fromPitch;
    car.speed *= Math.cos(fromPitch); // from here on, speed is across the ground
    return;
  }
  car.lift = lift;
  car.vy = vyGround;
}

/** In the air: no grip, so no engine, brakes or steering; gravity and a little air drag. */
function fly(car: Car, dt: number, ground: (x: number, z: number) => number): void {
  car.speed -= Math.sign(car.speed) * DRAG * car.speed * car.speed * dt;
  car.vy -= GRAVITY * dt;
  car.x += (-Math.sin(car.heading) * car.speed + Math.cos(car.heading) * car.slip) * dt;
  car.z += (-Math.cos(car.heading) * car.speed - Math.sin(car.heading) * car.slip) * dt;
  car.y += car.vy * dt;
  // the nose drops as it falls
  const along = Math.atan2(car.vy, Math.abs(car.speed) + 0.5) * Math.sign(car.speed || 1);
  car.pitch += (along - car.pitch) * Math.min(1, dt * 1.5);
  if (car.y > groundUnder(car, ground)) return;
  // down: the bump takes some speed off, more the harder it lands, and bends things
  car.impact = Math.max(car.impact, -car.vy);
  car.damage = Math.min(WRECKED, car.damage + crashDamage(-car.vy * 0.7));
  car.airborne = false;
  car.vy = 0;
  car.lift = undefined;
  car.speed *= 1 - Math.min(0.5, LAND_LOSS * Math.max(0, car.impact - 2)); // a soft touchdown costs nothing
  settle(car, ground);
}
