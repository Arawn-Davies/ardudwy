import { expect, test } from "vitest";
import { type Car, newCar, stepCar } from "./car";

const coast = { throttle: 0, steer: 0, handbrake: false };
const flat = (_x: number, _z: number) => 10;
const run = (car: Car, input: typeof coast, seconds: number, ground = flat) => {
  for (let t = 0; t < seconds * 60; t++) stepCar(car, input, 1 / 60, ground);
};

test("a parked car on level ground stays put", () => {
  const car = newCar(5, 7, 0);
  run(car, coast, 2);
  expect([car.x, car.z, car.speed]).toEqual([5, 7, 0]);
  expect(car.y).toBeCloseTo(10);
});

test("throttle pulls away forwards along the heading", () => {
  const car = newCar(0, 0, 0); // heading 0 faces north, -z
  run(car, { ...coast, throttle: 1 }, 3);
  expect(car.speed).toBeGreaterThan(8);
  expect(car.z).toBeLessThan(-10);
  expect(car.x).toBeCloseTo(0);
});

test("speed levels off rather than rising for ever", () => {
  const car = newCar(0, 0, 0);
  run(car, { ...coast, throttle: 1 }, 60);
  const top = car.speed;
  run(car, { ...coast, throttle: 1 }, 5);
  expect(top).toBeGreaterThan(30); // about 70 mph or more
  expect(top).toBeLessThan(50);
  expect(car.speed).toBeCloseTo(top, 0);
});

test("lifting off lets the car coast to a stop", () => {
  const car = newCar(0, 0, 0);
  run(car, { ...coast, throttle: 1 }, 3);
  const before = car.speed;
  run(car, coast, 2);
  expect(car.speed).toBeLessThan(before);
  run(car, coast, 120);
  expect(car.speed).toBe(0);
});

test("pulling back brakes hard, then reverses slowly", () => {
  const car = newCar(0, 0, 0);
  run(car, { ...coast, throttle: 1 }, 3);
  const before = car.speed;
  run(car, { ...coast, throttle: -1 }, 0.5);
  expect(before - car.speed).toBeGreaterThan(3); // far more than coasting loses
  run(car, { ...coast, throttle: -1 }, 20);
  expect(car.speed).toBeLessThan(0);
  expect(car.speed).toBeGreaterThan(-10);
});

test("the handbrake stops the car quickly and holds it", () => {
  const car = newCar(0, 0, 0);
  run(car, { ...coast, throttle: 1 }, 3);
  run(car, { ...coast, handbrake: true }, 3);
  expect(car.speed).toBe(0);
});

test("steering right turns the car clockwise, and only while it moves", () => {
  const still = newCar(0, 0, 0);
  run(still, { ...coast, steer: 1 }, 2);
  expect(still.heading).toBe(0);

  const car = newCar(0, 0, 0);
  run(car, { throttle: 0.5, steer: 1, handbrake: false }, 2);
  expect(car.heading).toBeLessThan(-0.3); // negative yaw is clockwise: north towards east
  expect(car.x).toBeGreaterThan(0.5);
});

test("steering left turns the other way and reversing swaps the turn", () => {
  const left = newCar(0, 0, 0);
  run(left, { throttle: 0.5, steer: -1, handbrake: false }, 2);
  expect(left.heading).toBeGreaterThan(0.3);

  const back = newCar(0, 0, 0);
  run(back, { throttle: -1, steer: 1, handbrake: false }, 3);
  expect(back.speed).toBeLessThan(0);
  expect(back.heading).toBeGreaterThan(0.05);
});

test("steering is gentler at speed", () => {
  const slow = newCar(0, 0, 0);
  slow.speed = 5;
  const fast = newCar(0, 0, 0);
  fast.speed = 30;
  for (const car of [slow, fast]) run(car, { ...coast, steer: 1 }, 0.5);
  // lock reached, compare the wheels' angle
  expect(Math.abs(fast.steerAngle)).toBeLessThan(Math.abs(slow.steerAngle));
});

const hill = (grade: number) => (_x: number, z: number) => 100 - z * grade; // rises to the north

test("the car sits on the ground and tilts with it", () => {
  const car = newCar(0, 0, 0);
  run(car, { ...coast, handbrake: true }, 0.5, hill(0.2));
  expect(car.y).toBeCloseTo(100, 1);
  expect(car.pitch).toBeCloseTo(Math.atan(0.2), 2); // nose up, facing uphill
  expect(car.roll).toBeCloseTo(0, 3);

  const across = newCar(0, 0, -Math.PI / 2); // facing east, hill rising on its left
  run(across, { ...coast, handbrake: true }, 0.5, hill(0.2));
  expect(across.pitch).toBeCloseTo(0, 3);
  expect(Math.abs(across.roll)).toBeCloseTo(Math.atan(0.2), 2);
});

test("an unbraked car rolls back down a steep hill", () => {
  const car = newCar(0, 0, 0);
  run(car, coast, 3, hill(0.3));
  expect(car.speed).toBeLessThan(-1);
  expect(car.z).toBeGreaterThan(1);
});

test("the handbrake holds on a hill", () => {
  const car = newCar(0, 0, 0);
  run(car, { ...coast, handbrake: true }, 3, hill(0.3));
  expect([car.speed, car.z]).toEqual([0, 0]);
});

test("the car climbs Ffordd Pen Llech's gradient, slowly", () => {
  const car = newCar(0, 0, 0);
  run(car, { ...coast, throttle: 1 }, 6, hill(0.37));
  expect(car.speed).toBeGreaterThan(1);
  const flatCar = newCar(0, 0, 0);
  run(flatCar, { ...coast, throttle: 1 }, 6);
  expect(car.speed).toBeLessThan(flatCar.speed * 0.6);
});

test("it does not stall on a gentle hill when coasting to rest", () => {
  const car = newCar(0, 0, 0);
  run(car, coast, 5, hill(0.01)); // too gentle to overcome rolling resistance
  expect(car.speed).toBe(0);
});
