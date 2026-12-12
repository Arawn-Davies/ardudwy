/**
 * A small car driven over the terrain.
 *
 * This is a simple model, not a physics engine: a bicycle model for steering,
 * engine, brakes, drag and rolling resistance along the heading, gravity along
 * the slope under the wheels, and the body resting on the ground at its four
 * wheels. Heading 0 faces north (-Z); positive heading turns left.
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
};
export type CarInput = { throttle: number; steer: number; handbrake: boolean };

/** What the wheels are on: tyre grip (friction coefficient) and rolling resistance in m/s². */
export type Surface = { grip: number; rolling: number };
export const ROAD_SURFACE: Surface = { grip: 0.9, rolling: 0.25 };
/** Grass, mud and rough ground: half the grip and much more drag. */
export const GROUND_SURFACE: Surface = { grip: 0.45, rolling: 1.2 };

export const WHEELBASE = 1.9; // metres: a small hatchback
export const TRACK = 1.13;
const ENGINE = 4.2; // metres per second squared in low gear: enough to pull up a 37% hill
// Above about 24 mph the engine's power, not its low gearing, is the limit, so
// acceleration falls away as speed rises: about 12 s to 60 mph, 90 mph flat out.
const POWER = 45; // watts per kilogram
const REVERSE_ENGINE = 3.0;
const MAX_REVERSE = 8.0; // metres per second
const BRAKE = 9.0;
const HANDBRAKE = 12.0;
const DRAG = 0.00054; // air drag per (m/s) squared: with POWER, top speed is 40.2 m/s (90 mph)
const GRAVITY = 9.81;
const MAX_STEER = 0.6; // radians at a standstill
const STEER_FADE = 12; // metres per second at which the lock has halved
const STEER_RATE = 2.5; // radians per second the wheels can turn
const STILL = 1e-3;
const CLIFF = 0.87; // radians (50 degrees): a face this steep stops the car like a wall

export function newCar(x: number, z: number, heading: number): Car {
  return { x, z, y: 0, heading, speed: 0, steerAngle: 0, pitch: 0, roll: 0 };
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
  settle(car, ground);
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
    settle(car, ground);
  }
}
