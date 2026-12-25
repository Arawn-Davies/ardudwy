import { describe, expect, test } from "vitest";
import { IDLE, REDLINE, layersOf, newRevs, stepRevs } from "./engine";

/** Driven flat out from a stand for `seconds`, gathering `accel` m/s each second: every step's revs and gear. */
const drive = (seconds: number, accel: number, throttle = 1) => {
  const r = newRevs();
  const out: { rpm: number; gear: number; speed: number }[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    const speed = Math.min(45, t * accel);
    stepRevs(r, "petrol", { speed, throttle }, 1 / 60);
    out.push({ rpm: r.rpm, gear: r.gear, speed });
  }
  return out;
};

describe("the engine's revs", () => {
  test("it idles at a stand", () => {
    const r = newRevs();
    for (let i = 0; i < 120; i++) stepRevs(r, "petrol", { speed: 0, throttle: 0 }, 1 / 60);
    expect(r.rpm).toBeCloseTo(IDLE.petrol, -2);
    expect(r.gear).toBe(1);
  });

  test("it goes up through the gears as it gathers speed, one at a time, and never past the red line", () => {
    const run = drive(15, 4);
    const gears = run.map((r) => r.gear);
    expect(gears.at(-1)).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < gears.length; i++) expect(gears[i] - gears[i - 1]).toBeLessThanOrEqual(1);
    expect(Math.max(...run.map((r) => r.rpm))).toBeLessThanOrEqual(REDLINE.petrol);
  });

  test("the revs drop at a change up, and don't jump from one step to the next", () => {
    const run = drive(15, 4);
    const change = run.findIndex((r, i) => i > 0 && r.gear > run[i - 1].gear);
    expect(run[change + 25].rpm).toBeLessThan(run[change - 1].rpm - 500);
    for (let i = 1; i < run.length; i++) expect(Math.abs(run[i].rpm - run[i - 1].rpm)).toBeLessThan(400);
  });

  test("driven gently it changes up sooner", () => {
    const top = (throttle: number) => Math.max(...drive(12, 2, throttle).map((r) => r.rpm));
    expect(top(0.3)).toBeLessThan(top(1) - 800);
  });

  test("slowing down, it comes back to first", () => {
    const r = newRevs();
    for (let i = 0; i < 900; i++) stepRevs(r, "petrol", { speed: 30, throttle: 0.6 }, 1 / 60);
    expect(r.gear).toBeGreaterThan(2);
    for (let i = 0; i < 600; i++) stepRevs(r, "petrol", { speed: Math.max(0, 30 - i / 10), throttle: 0 }, 1 / 60);
    expect(r.gear).toBe(1);
  });

  test("wheels off the ground, it races", () => {
    const r = newRevs();
    for (let i = 0; i < 90; i++) stepRevs(r, "petrol", { speed: 5, throttle: 1, free: true }, 1 / 60);
    expect(r.rpm).toBeGreaterThan(5000);
  });

  test("two loops at most are blended, together always as loud, each bent no further than it sounds right", () => {
    for (let rpm = 800; rpm <= 6400; rpm += 50) {
      const l = layersOf({ rpm, gear: 2, load: 1 }, "petrol");
      expect(l.length).toBeGreaterThan(0);
      expect(l.length).toBeLessThanOrEqual(2);
      expect(l.reduce((s, x) => s + x.gain ** 2, 0)).toBeCloseTo(1, 1);
      for (const x of l) expect(x.rate).toBeGreaterThan(0.45);
      for (const x of l) expect(x.rate).toBeLessThan(2.2);
    }
  });

  test("off the throttle it's quieter", () => {
    const loud = (load: number) => layersOf({ rpm: 3000, gear: 3, load }, "petrol").reduce((s, x) => s + x.gain, 0);
    expect(loud(0)).toBeLessThan(loud(1) * 0.75);
  });
});
