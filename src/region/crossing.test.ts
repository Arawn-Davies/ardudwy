import { expect, test } from "vitest";
import { CROSSING, cloudsAt, crossingAt, flightOn } from "./crossing";

test("the crossing: the screen fades to black, the flight between plays, then you go", () => {
  expect(crossingAt(0)).toMatchObject({ black: 0, scene: 0, go: false });
  expect(crossingAt(CROSSING.fade / 2).black).toBeCloseTo(0.5);
  expect(crossingAt(CROSSING.fade)).toMatchObject({ black: 1, go: false });
  // the scene fades up out of the black, and back down to it before you go
  const mid = crossingAt(CROSSING.fade + CROSSING.scene / 2);
  expect(mid.scene).toBe(1);
  expect(mid.progress).toBeCloseTo(0.5);
  expect(crossingAt(CROSSING.fade + 0.1).scene).toBeGreaterThan(0);
  expect(crossingAt(CROSSING.fade + 0.1).scene).toBeLessThan(1);
  expect(crossingAt(CROSSING.fade + CROSSING.scene - 0.05).scene).toBeLessThan(0.5);
  expect(crossingAt(CROSSING.fade + CROSSING.scene).go).toBe(true);
});

test("the clouds stream past the way you're not going (flying east: right to left), wrapping round, the same each time", () => {
  const a = cloudsAt(0, 1, 800);
  const b = cloudsAt(1, 1, 800);
  expect(a.length).toBeGreaterThan(5);
  expect(cloudsAt(0, 1, 800)).toEqual(a); // (the same clouds every crossing)
  // each moves left, the nearer (bigger) faster, unless it's wrapped round to the right
  for (let i = 0; i < a.length; i++) if (b[i].x < a[i].x + 1) expect(a[i].x - b[i].x).toBeGreaterThan(0);
  expect(b.every((c) => c.x >= -c.r && c.x <= 800 + c.r)).toBe(true);
  const west = cloudsAt(1, -1, 800);
  for (let i = 0; i < a.length; i++) if (west[i].x > a[i].x - 1 && Math.abs(west[i].x - a[i].x) < 400) expect(west[i].x).toBeGreaterThan(a[i].x);
});

test("the flight goes on over the other region's loading, its clouds where the time between puts them", () => {
  const text = JSON.stringify({ text: "Flying west", dir: -1, since: 0.6, at: 5000 });
  expect(flightOn(text, 7000)).toEqual({ text: "Flying west", dir: -1, since: 2.6, at: 7000 });
  expect(flightOn(text, 5000 + 61_000)).toBeUndefined();
  for (const bad of [null, "nope", "{}", JSON.stringify({ text: "x", dir: 3, since: 0, at: 5000 })]) expect(flightOn(bad, 5000)).toBeUndefined();
});
