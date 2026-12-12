import * as THREE from "three";
import { expect, test } from "vitest";
import { TRACK, WHEELBASE } from "./car";
import { buildCarMesh } from "./carMesh";

test("the car is a small hatchback: about 2.9 m long and 1.3 m wide", () => {
  const box = new THREE.Box3().setFromObject(buildCarMesh());
  const size = box.getSize(new THREE.Vector3());
  expect(size.z).toBeCloseTo(2.93, 1);
  expect(size.x).toBeGreaterThan(1.2);
  expect(size.x).toBeLessThan(1.45);
  expect(size.y).toBeLessThan(1.2);
});

test("its wheels are where the car model steers from", () => {
  expect(WHEELBASE).toBeCloseTo(1.9, 1);
  expect(TRACK).toBeCloseTo(1.13, 1);
});
