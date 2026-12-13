import { expect, test } from "vitest";
import { SAMPLE_RATE, renderCheer, renderSmash } from "./synth";

const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const rms = (x: Float32Array, from: number, to: number) => {
  let s = 0;
  for (let i = Math.floor(from * SAMPLE_RATE); i < Math.floor(to * SAMPLE_RATE); i++) s += x[i] ** 2;
  return Math.sqrt(s / ((to - from) * SAMPLE_RATE));
};

test("the smash cracks loud at once and dies away", () => {
  const x = renderSmash();
  expect(x.every(Number.isFinite)).toBe(true);
  expect(peak(x)).toBeGreaterThan(0.1);
  expect(peak(x)).toBeLessThan(2);
  expect(rms(x, 0, 0.05)).toBeGreaterThan(rms(x, 0.6, 0.75) * 10);
});

test("the cheer swells and fades over a couple of seconds", () => {
  const x = renderCheer(6);
  expect(x.every(Number.isFinite)).toBe(true);
  expect(peak(x)).toBeLessThan(3);
  expect(rms(x, 0, 0.2)).toBeLessThan(0.01); // quiet before it starts
  expect(rms(x, 0.8, 1.4)).toBeGreaterThan(0.02); // the roar
});
