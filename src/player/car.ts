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
  /** How hard it last came down, metres per second; the game reads it and sets it back to 0. */
  impact: number;
};
export type CarInput = { throttle: number; steer: number; handbrake: boolean };

/** What the wheels are on: tyre grip (friction coefficient) and rolling resistance in m/s². */
export type Surface = { grip: number; rolling: number };
export const ROAD_SURFACE: Surface = { grip: 0.9, rolling: 0.25 };
/** Grass, mud and rough ground: half the grip and much more drag. */
export const GROUND_SURFACE: Surface = { grip: 0.45, rolling: 1.2 };

export const WHEELBASE = 1.9; // metres: a small hatchback
export const TRACK = 1.13;
const ENGINE = 5.2; // metres per second squared in low gear: enough to pull up a 45% hill
// Above about 25 mph the engine's power, not its low gearing, is the limit, so
// acceleration falls away as speed rises: about 8 s to 60 mph, 90 mph flat out.
const POWER = 66; // watts per kilogram
const REVERSE_ENGINE = 3.0;
const MAX_REVERSE = 8.0; // metres per second
const BRAKE = 9.0;
const HANDBRAKE = 12.0;
const DRAG = 0.00086; // air drag per (m/s) squared: with POWER, top speed is about 40 m/s (90 mph)
const GRAVITY = 9.81;
const MAX_STEER = 0.6; // radians at a standstill
const STEER_FADE = 12; // metres per second at which the lock has halved
const STEER_RATE = 2.5; // radians per second the wheels can turn
const STILL = 1e-3;
const CLIFF = 0.87; // radians (50 degrees): a face this steep stops the car like a wall
const LEAVE = 0.04; // metres the ground must drop below the car's fall before it counts as airborne
const LAND_LOSS = 0.04; // share of speed lost per m/s of landing impact, up to half

export function newCar(x: number, z: number, heading: number): Car {
  return { x, z, y: 0, heading, speed: 0, steerAngle: 0, pitch: 0, roll: 0, vy: 0, airborne: false, impact: 0 };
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
  if (car.airborne) return fly(car, dt, ground);
  const yBefore = car.y;
  settle(car, ground);
  if (Math.abs(car.y - yBefore) > 0.5) car.vy = 0; // put down somewhere new, not driven there
  const surface = surfaceAt(car.x, car.z);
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
        const pull = Math.min(ENGINE, POWER / Math.max(Math.abs(car.speed), 1e-6));
        drive = Math.min(pull * input.throttle, traction);
      }
    } else if (input.throttle < 0) {
      if (car.speed > STILL) braking += BRAKE * -input.throttle;
      else if (car.speed > -MAX_REVERSE) drive = -Math.min(REVERSE_ENGINE * -input.throttle, traction);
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
  car.heading += (car.speed / WHEELBASE) * Math.tan(car.steerAngle) * dt;
  // speed is along the slope; on the map the car covers less ground
  const level = car.speed * Math.cos(car.pitch) * dt;
  car.x += -Math.sin(car.heading) * level;
  car.z += -Math.cos(car.heading) * level;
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

  // Where would the car be if it were simply falling? If the ground has dropped
  // away below that, it has left the ground: over a crest, or off an edge.
  const falling = fromY + car.vy * dt - 0.5 * GRAVITY * dt * dt;
  if (car.y < falling - LEAVE && Math.abs(car.speed) > 1) {
    car.airborne = true;
    car.y = falling;
    car.vy -= GRAVITY * dt;
    car.pitch = fromPitch;
    car.speed *= Math.cos(fromPitch); // from here on, speed is across the ground
    return;
  }
  car.vy = (car.y - fromY) / dt;
}

/** In the air: no grip, so no engine, brakes or steering; gravity and a little air drag. */
function fly(car: Car, dt: number, ground: (x: number, z: number) => number): void {
  car.speed -= Math.sign(car.speed) * DRAG * car.speed * car.speed * dt;
  car.vy -= GRAVITY * dt;
  car.x += -Math.sin(car.heading) * car.speed * dt;
  car.z += -Math.cos(car.heading) * car.speed * dt;
  car.y += car.vy * dt;
  // the nose drops as it falls
  const along = Math.atan2(car.vy, Math.abs(car.speed) + 0.5) * Math.sign(car.speed || 1);
  car.pitch += (along - car.pitch) * Math.min(1, dt * 1.5);
  if (car.y > groundUnder(car, ground)) return;
  // down: the bump takes some speed off, more the harder it lands
  car.impact = Math.max(car.impact, -car.vy);
  car.airborne = false;
  car.vy = 0;
  car.speed *= 1 - Math.min(0.5, LAND_LOSS * Math.max(0, car.impact - 2)); // a soft touchdown costs nothing
  settle(car, ground);
}
