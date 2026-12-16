import { expect, test } from "vitest";
import { BOATS, type BoatKind, newBoat, sailDrive, stepAshore, stepBoat, windAt } from "./boat";

// the sea west of x = 0; the land east of it
const surface = (x: number, _z: number) => (x < 0 ? 0.4 : undefined);
const calm = { from: (3 * Math.PI) / 4, strength: 0.7 }; // (from the south-west: a heading of 3π/4 points into it)
const KINDS: BoatKind[] = ["rowing", "dinghy", "motor", "yacht", "jetski"];

test("each boat floats on the drawn water, bobbing a little on its waves, never sinking through it", () => {
  for (const kind of KINDS) {
    const b = newBoat(kind, -50, 0, 0);
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 600; k++) {
      stepBoat(b, { throttle: 0, steer: 0 }, 1 / 60, surface, calm, k / 60);
      lo = Math.min(lo, b.y);
      hi = Math.max(hi, b.y);
    }
    expect(hi - lo, kind).toBeGreaterThan(0.02); // (it bobs)
    // the water's drawn as a flat sheet (its waves only shade it): a boat rides it, bobbing a little, never
    // sinking through it nor lifting clear
    expect(lo, kind).toBeGreaterThan(0.4 - 0.12);
    expect(hi, kind).toBeLessThan(0.4 + 0.12);
  }
});

test("each boat gets up to about its top speed, under power, and turns", () => {
  for (const kind of KINDS) {
    const b = newBoat(kind, -5000, 0, Math.PI / 2); // (heading west, out to sea: forward is -x)
    if (kind === "yacht") b.heading = 0; // (north: a broad reach in a south-westerly)
    for (let k = 0; k < 60 * 40; k++) stepBoat(b, { throttle: 1, steer: 0 }, 1 / 60, surface, calm, k / 60);
    const top = kind === "yacht" ? BOATS.yacht.top * sailDrive(b.heading, calm) * calm.strength : BOATS[kind].top;
    expect(b.speed, kind).toBeGreaterThan(top * 0.85);
    expect(b.speed, kind).toBeLessThan(top * 1.05);
    const h = b.heading;
    for (let k = 0; k < 60; k++) stepBoat(b, { throttle: 1, steer: 1 }, 1 / 60, surface, calm, k / 60);
    expect(b.heading, kind).not.toBeCloseTo(h, 1);
  }
  expect(BOATS.rowing.top).toBeCloseTo(2, 0);
  expect(BOATS.dinghy.top).toBeCloseTo(4, 0);
  expect(BOATS.motor.top).toBeCloseTo(9, 0);
  expect(BOATS.jetski.top).toBeGreaterThan(BOATS.motor.top);
});

test("the shore stops a boat: it grounds and stays on the water", () => {
  for (const kind of KINDS) {
    const b = newBoat(kind, -30, 0, -Math.PI / 2); // (heading east, at the land)
    let grounded = false;
    for (let k = 0; k < 60 * 30; k++) if (stepBoat(b, { throttle: 1, steer: 0 }, 1 / 60, surface, { from: Math.PI / 2, strength: 1 }, k / 60) === "grounded") grounded = true;
    expect(grounded, kind).toBe(true);
    expect(b.x, kind).toBeLessThan(0);
    expect(b.speed, kind).toBe(0);
  }
});

test("a yacht can't sail into the wind; it sails across it, and with the sail down only motors slowly", () => {
  const wind = { from: 0, strength: 1 }; // (from the north: heading 0 is north, into it)
  expect(sailDrive(0, wind)).toBe(0);
  expect(sailDrive(Math.PI / 2, wind)).toBeGreaterThan(0.8);
  const y = newBoat("yacht", -5000, 0, 0);
  for (let k = 0; k < 60 * 30; k++) stepBoat(y, { throttle: 1, steer: 0 }, 1 / 60, surface, wind, k / 60);
  expect(y.speed).toBeLessThan(0.2);
  y.sail = false;
  for (let k = 0; k < 60 * 30; k++) stepBoat(y, { throttle: 1, steer: 0 }, 1 / 60, surface, wind, k / 60);
  expect(y.speed).toBeGreaterThan(1);
  expect(y.speed).toBeLessThan(2.5);
});

test("the wind: from the south-west, its strength varying through the day", () => {
  const a = windAt(6 * 60), b = windAt(15 * 60);
  expect(a.from).toBeCloseTo((3 * Math.PI) / 4);
  expect(a.strength).not.toBeCloseTo(b.strength, 2);
  for (let m = 0; m < 1440; m += 30) {
    expect(windAt(m).strength).toBeGreaterThan(0.2);
    expect(windAt(m).strength).toBeLessThanOrEqual(1);
  }
});

test("leaving a boat: ashore if there's dry land beside it, else into the water, swimming", () => {
  const near = newBoat("dinghy", -1, 0, 0); // (1 m off the beach)
  const out = stepAshore(near, (x) => x >= 0);
  expect(out.swimming).toBe(false);
  expect(out.x).toBeGreaterThanOrEqual(0);
  const far = newBoat("dinghy", -200, 0, 0);
  const off = stepAshore(far, (x) => x >= 0);
  expect(off.swimming).toBe(true);
  expect(Math.hypot(off.x - far.x, off.z - far.z)).toBeLessThan(4);
});
