import { describe, expect, test } from "vitest";
import { SOUNDS, SOUND_NAMES, type SoundName, TAKES, lasts, takeNumber } from "./catalogue";
import { SAMPLE_RATE } from "./dsp";
import { renderTake } from "./render";

const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const made = TAKES.map((t) => ({ ...t, x: renderTake(t.name, t.take) }));

describe("the sounds made in code", () => {
  test("every take of every sound is there: loud enough to hear, and never clipped", () => {
    for (const { name, take, x } of made) {
      const what = `${name} ${take}`;
      expect(x.length, what).toBeGreaterThan(SAMPLE_RATE * 0.015);
      expect(x.every(Number.isFinite), what).toBe(true);
      expect(peak(x), what).toBeGreaterThan(0.15);
      expect(peak(x), what).toBeLessThanOrEqual(1);
    }
  });

  test("a loop's end runs on into its start without a click", () => {
    for (const { name, x } of made.filter((m) => "loop" in SOUNDS[m.name])) {
      let step = 0;
      for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i] - x[i - 1]));
      expect(Math.abs(x[0] - x[x.length - 1]), name).toBeLessThanOrEqual(step);
      // (nor a gap: the last twentieth of a second is about as loud as the loop is anywhere quiet)
      const n = Math.round(SAMPLE_RATE * 0.05);
      const rms = (from: number) => Math.sqrt(x.subarray(from, from + n).reduce((s, v) => s + v * v, 0) / n);
      let quiet = Infinity;
      for (let k = n; k + 2 * n < x.length; k += n) quiet = Math.min(quiet, rms(k));
      expect(rms(x.length - n), name).toBeGreaterThan(quiet * 0.4);
    }
  });

  test("one that doesn't loop starts from nothing and dies away to nothing", () => {
    for (const { name, take, x } of made.filter((m) => !("loop" in SOUNDS[m.name]))) {
      expect(Math.abs(x[0]), `${name} ${take}`).toBeLessThan(0.05);
      expect(Math.abs(x[x.length - 1]), `${name} ${take}`).toBeLessThan(0.02);
    }
  });

  test("the takes are the same in every build, and not the same as each other", () => {
    expect(renderTake("step-road", 1)).toEqual(renderTake("step-road", 1));
    expect(renderTake("step-road", 0)).not.toEqual(renderTake("step-road", 1));
  });

  test("they take no more than 32 MB between them", () => {
    expect(made.reduce((s, m) => s + m.x.length * 2, 0)).toBeLessThan(32e6);
  });

  test("none lasts longer than the game thinks it does (it would be cut off)", () => {
    for (const { name, take, x } of made.filter((m) => !("loop" in SOUNDS[m.name]))) expect(x.length / SAMPLE_RATE, `${name} ${take}`).toBeLessThanOrEqual(lasts(name));
  });

  test("the takes are numbered in one order", () => {
    TAKES.forEach((t, i) => expect(takeNumber(t.name, t.take)).toBe(i));
  });
});

test("nothing's lost beside your engine: every sound's loudest tenth of a second is within reach of it", () => {
  const loudest = (name: SoundName) => {
    const x = renderTake(name, 0), n = SAMPLE_RATE / 10;
    let most = 0;
    for (let k = 0; k < x.length; k += n) most = Math.max(most, Math.sqrt(x.slice(k, k + n).reduce((s, v) => s + v * v, 0) / n));
    return 20 * Math.log10(most * SOUNDS[name].gain);
  };
  const engine = loudest("engine-idle");
  expect(SOUND_NAMES.filter((n) => loudest(n) < engine - 9)).toEqual([]);
});
