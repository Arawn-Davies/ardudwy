import { expect, test } from "vitest";
import { LIMBS, newRagdoll, stepRagdoll } from "./ragdoll";

const flat = () => 0;
const run = (r: ReturnType<typeof newRagdoll>, seconds: number, ground: (x: number, z: number) => number = flat, each?: () => void) => {
  for (let i = 0; i < seconds * 120; i++) {
    stepRagdoll(r, 1 / 120, ground);
    each?.();
  }
};

test("hit by a car at 30 mph, a body is thrown several metres the way the car was going, and comes down", () => {
  const r = newRagdoll(0, 0, 0, { x: 0, y: 3, z: -13 }, 7);
  let highest = 0;
  run(r, 4, flat, () => (highest = Math.max(highest, r.y)));
  expect(r.z).toBeLessThan(-4);
  expect(Math.abs(r.x)).toBeLessThan(2);
  expect(highest).toBeGreaterThan(0.3); // off the ground for a moment
  expect(r.settled).toBe(true);
});

test("it never sinks into the ground, even on a slope", () => {
  const slope = (_x: number, z: number) => z * 0.3;
  const r = newRagdoll(0, 0, 0, { x: 0, y: 2, z: 10 }, 3);
  run(r, 5, slope, () => expect(r.y).toBeGreaterThanOrEqual(slope(r.x, r.z) - 1e-6));
});

test("it ends lying flat, sprawled, not standing", () => {
  for (const seed of [1, 2, 3, 4]) {
    const r = newRagdoll(0, 0, 0, { x: 4, y: 1, z: 2 }, seed);
    run(r, 6);
    expect(Math.abs(Math.abs(r.pitch) - Math.PI / 2)).toBeLessThan(0.25);
    const angles = r.limbs.map((l) => l.angle);
    expect(new Set(angles.map((a) => a.toFixed(2))).size).toBeGreaterThan(2); // arms and legs every which way
    expect(angles.length).toBe(LIMBS);
  }
});

test("a punch knocks someone back a step or two, not across the street", () => {
  const r = newRagdoll(0, 0, 0, { x: 3, y: 0.5, z: 0 }, 5);
  run(r, 4);
  expect(r.x).toBeGreaterThan(0.3);
  expect(r.x).toBeLessThan(3);
});

test("the same hit lands the same way", () => {
  const a = newRagdoll(0, 0, 0, { x: 2, y: 2, z: -8 }, 9);
  const b = newRagdoll(0, 0, 0, { x: 2, y: 2, z: -8 }, 9);
  run(a, 3);
  run(b, 3);
  expect(a.x).toBeCloseTo(b.x);
  expect(a.pitch).toBeCloseTo(b.pitch);
});
