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

export const WHEELBASE = 2.5; // metres
export const TRACK = 1.5;
const ENGINE = 5.0; // metres per second squared at full throttle
const REVERSE_ENGINE = 3.0;
const MAX_REVERSE = 8.0; // metres per second
const BRAKE = 9.0;
const HANDBRAKE = 12.0;
const ROLLING = 0.25; // rolling resistance, metres per second squared
const DRAG = 0.0033; // air drag per (m/s) squared: top speed about 38 m/s (85 mph)
const GRAVITY = 9.81;
const MAX_STEER = 0.6; // radians at a standstill
const STEER_FADE = 12; // metres per second at which the lock has halved
const STEER_RATE = 2.5; // radians per second the wheels can turn
const STILL = 1e-3;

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
): void {
  settle(car, ground);

  // What pushes the car along its heading: the engine or brakes, and the slope.
  let drive = 0;
  let braking = input.handbrake ? HANDBRAKE : 0;
  if (!input.handbrake) {
    if (input.throttle > 0) {
      if (car.speed >= -STILL) drive = ENGINE * input.throttle;
      else braking += BRAKE * input.throttle;
    } else if (input.throttle < 0) {
      if (car.speed > STILL) braking += BRAKE * -input.throttle;
      else if (car.speed > -MAX_REVERSE) drive = REVERSE_ENGINE * input.throttle;
    }
  }
  const push = drive - GRAVITY * Math.sin(car.pitch);
  const resist = ROLLING + braking + DRAG * car.speed * car.speed;

  if (Math.abs(car.speed) <= STILL) {
    // at rest: it only moves off if the push beats what holds it
    car.speed = Math.abs(push) <= ROLLING + braking ? 0 : (push - Math.sign(push) * resist) * dt;
  } else {
    const next = car.speed + (push - Math.sign(car.speed) * resist) * dt;
    const stopped = Math.sign(next) !== Math.sign(car.speed);
    car.speed = stopped && Math.abs(push) <= ROLLING + braking ? 0 : next;
  }

  const lock = MAX_STEER / (1 + Math.abs(car.speed) / STEER_FADE);
  const target = -input.steer * lock;
  const turn = STEER_RATE * dt;
  car.steerAngle += Math.min(turn, Math.max(-turn, target - car.steerAngle));
  car.steerAngle = Math.min(lock, Math.max(-lock, car.steerAngle));

  car.heading += (car.speed / WHEELBASE) * Math.tan(car.steerAngle) * dt;
  car.x += -Math.sin(car.heading) * car.speed * dt;
  car.z += -Math.cos(car.heading) * car.speed * dt;
  settle(car, ground);
}
