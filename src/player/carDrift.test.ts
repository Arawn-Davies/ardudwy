import { expect, test } from "vitest";
import { newCar } from "./car";
import { coast } from "./drive";

const flat = () => 0;
const open = (x: number, z: number) => ({ x, z });

test("a car left at speed rolls on, slowing only gently", () => {
  const car = newCar(0, 0, 0);
  car.speed = 30;
  for (let k = 0; k < 60; k++) coast(car, 1 / 60, flat, open, 0.9);
  expect(car.speed).toBeGreaterThan(26); // about a second later it is still going almost as fast
  expect(car.z).toBeLessThan(-27);
});

test("it comes to rest in the end and then stays put on a slope", () => {
  const car = newCar(0, 0, 0);
  car.speed = 8;
  for (let k = 0; k < 60 * 60; k++) coast(car, 1 / 60, flat, open, 0.9);
  expect(car.speed).toBe(0);
  const hill = (_x: number, z: number) => -z * 0.1;
  const z = car.z;
  for (let k = 0; k < 60 * 5; k++) coast(car, 1 / 60, hill, open, 0.9);
  expect(car.z).toBeCloseTo(z, 3);
});

test("a rolling car still stops at walls", () => {
  const wall = (x: number, z: number) => (z < -20.9 ? { x, z: -20.9 } : { x, z });
  const car = newCar(0, 0, 0);
  car.speed = 25;
  for (let k = 0; k < 120; k++) coast(car, 1 / 60, flat, wall, 0.9);
  expect(car.z).toBeGreaterThanOrEqual(-20.91);
  expect(Math.abs(car.speed)).toBeLessThan(1);
});
