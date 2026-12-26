import { type Car, type CarInput, type Surface, crashDamage, stepCar } from "./car";

const CONTACT = 1e-3; // metres: smaller corrections are rounding, not a collision
const MAX_STEPS = 64;

/**
 * Drive the car for one frame among solid things.
 *
 * The frame is split into steps short enough that the car cannot jump over a
 * wall, and when something pushes back the car loses only the part of its
 * speed that was going into it, so it slides along a wall it grazes and stops
 * against one it hits square on.
 */
export function driveStep(
  car: Car,
  input: CarInput,
  dt: number,
  floorAt: (x: number, z: number) => number,
  solidAt: (x: number, z: number, radius: number) => { x: number; z: number },
  radius: number,
  surfaceAt?: (x: number, z: number) => Surface,
): void {
  const reach = (Math.abs(car.speed) + 10 * dt) * dt; // generous: speed can rise during the frame
  const steps = Math.min(MAX_STEPS, Math.max(1, Math.ceil(reach / (radius * 0.4))));
  const h = dt / steps;
  for (let s = 0; s < steps; s++) {
    stepCar(car, input, h, floorAt, surfaceAt);
    const clear = solidAt(car.x, car.z, radius);
    const dx = clear.x - car.x;
    const dz = clear.z - car.z;
    const d = Math.hypot(dx, dz);
    if (d === 0) continue;
    car.x = clear.x;
    car.z = clear.z;
    if (d <= CONTACT) continue;
    // the push direction is the wall's normal; cancel the speed going into it, and that much is the hit
    const along = (-Math.sin(car.heading) * dx - Math.cos(car.heading) * dz) / d;
    if (car.speed * along < 0) {
      const into = Math.abs(car.speed * along);
      if (into>car.crash) {
        car.crash = into;
        car.contact = {x:car.x-radius*dx/d, y:car.y+1, z:car.z-radius*dz/d};
      }
      car.damage = Math.min(100, car.damage + crashDamage(into));
      car.speed *= Math.max(0, 1 - along * along);
    }
  }
}

const SETTLE = 0.3; // m/s below which an abandoned car is treated as parked

/**
 * A car nobody is driving: it rolls on in neutral, slowing gently and still
 * stopped by whatever is solid, until it is all but still; then it holds.
 */
export function coast(
  car: Car,
  dt: number,
  floorAt: (x: number, z: number) => number,
  solidAt: (x: number, z: number, radius: number) => { x: number; z: number },
  radius: number,
  surfaceAt?: (x: number, z: number) => Surface,
): void {
  const parked = Math.abs(car.speed) < SETTLE;
  driveStep(car, { throttle: 0, steer: 0, handbrake: parked }, dt, floorAt, solidAt, radius, surfaceAt);
}
