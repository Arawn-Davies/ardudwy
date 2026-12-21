import { expect, test } from "vitest";
import { createDryKeeper } from "./keepDry";

// a reservoir up at 101 m, everything else dry and low
const wet = (x: number, _z: number) => x > 100 && x < 150;
const ground = (x: number, _z: number) => (x > 100 && x < 150 ? 101 : 5);

test("a car can't drive into the water: it stops at its last dry spot", () => {
  const keep = createDryKeeper();
  const car = { x: 95, z: 0 };
  expect(keep(car, { x: 99, z: 0 }, wet, ground)).toEqual({ x: 99, z: 0 });
  expect(keep(car, { x: 101, z: 0 }, wet, ground)).toEqual({ x: 99, z: 0 });
});

test("a new, stolen or summoned car starts its last dry spot where it is (not the last car's, down in the town)", () => {
  const keep = createDryKeeper();
  const old = { x: 0, z: 0 };
  keep(old, { x: 1, z: 0 }, wet, ground); // (the old car, last dry at 5 m by the town)
  const stolen = { x: 99.5, z: 0 }; // (taken beside the reservoir)
  expect(keep(stolen, { x: 99.8, z: 0 }, wet, ground)).toEqual({ x: 99.8, z: 0 });
  expect(keep(stolen, { x: 101, z: 0 }, wet, ground), "into the reservoir").toEqual({ x: 99.8, z: 0 });
});

test("stranded in water (a surge): only out, never deeper", () => {
  const keep = createDryKeeper();
  const sea = (x: number) => x < 0;
  const floor = (x: number) => x; // (deeper the further out)
  const car = { x: -5, z: 0 };
  expect(keep(car, { x: -6, z: 0 }, sea, floor), "deeper").toEqual({ x: -5, z: 0 });
  expect(keep(car, { x: -4, z: 0 }, sea, floor), "out").toEqual({ x: -4, z: 0 });
});
