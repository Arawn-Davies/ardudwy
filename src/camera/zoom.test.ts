import { expect, test } from "vitest";
import { createZoom } from "./zoom";

const settle = (z: ReturnType<typeof createZoom>, seconds = 3) => {
  for (let t = 0; t < seconds; t += 1 / 60) z.step(1 / 60);
};

test("a step of the wheel eases the zoom there over a moment, not in one jump", () => {
  const z = createZoom({ min: 0.4, max: 2.5 });
  expect(z.now()).toBe(1);
  z.by(-1); // (out)
  z.step(1 / 60);
  expect(z.now()).toBeGreaterThan(1);
  expect(z.now()).toBeLessThan(1.1);
  settle(z);
  expect(z.now()).toBeCloseTo(1.2, 2);
});

test("it stops at its nearest and its farthest", () => {
  const z = createZoom({ min: 0.4, max: 2.5 });
  for (let k = 0; k < 40; k++) z.by(-1);
  settle(z);
  expect(z.now()).toBeCloseTo(2.5, 3);
  for (let k = 0; k < 40; k++) z.by(1);
  settle(z);
  expect(z.now()).toBeCloseTo(0.4, 3);
  expect(z.firstPerson()).toBe(false);
});

test("with a first-person view, one more step in from the nearest goes into it, and one out comes back", () => {
  const z = createZoom({ min: 0.4, max: 2.5, firstPerson: true });
  for (let k = 0; k < 40; k++) z.by(1);
  settle(z);
  expect(z.firstPerson()).toBe(true);
  z.by(1); // (no further in than that)
  expect(z.firstPerson()).toBe(true);
  z.by(-1);
  expect(z.firstPerson()).toBe(false);
  settle(z);
  expect(z.now()).toBeCloseTo(0.4, 3);
});

test("a first-person view taken away (out of the car, onto a bike) puts the camera back at its nearest", () => {
  const z = createZoom({ min: 0.4, max: 2.5, firstPerson: true });
  for (let k = 0; k < 40; k++) z.by(1);
  z.allowFirstPerson(false);
  expect(z.firstPerson()).toBe(false);
  settle(z);
  expect(z.now()).toBeCloseTo(0.4, 3);
});
