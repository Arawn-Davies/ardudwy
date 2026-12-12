import * as THREE from "three";
import { expect, test } from "vitest";
import { keepAboveGround, stepFly } from "./flyCamera";

const still = { forward: 0, right: 0, up: 0, boost: false };

test("stepFly moves forward along yaw (yaw 0 looks north, -z)", () => {
  const p = new THREE.Vector3();
  stepFly(p, 0, 0, { ...still, forward: 1 }, 1);
  expect(p.x).toBeCloseTo(0);
  expect(p.z).toBeCloseTo(-30);
});

test("stepFly boost is 10x", () => {
  const p = new THREE.Vector3();
  stepFly(p, 0, 0, { ...still, forward: 1, boost: true }, 1);
  expect(p.z).toBeCloseTo(-300);
});

test("stepFly right at yaw 0 is east (+x)", () => {
  const p = new THREE.Vector3();
  stepFly(p, 0, 0, { ...still, right: 1 }, 1);
  expect(p.x).toBeCloseTo(30);
  expect(p.z).toBeCloseTo(0);
});

test("stepFly forward follows pitch", () => {
  const p = new THREE.Vector3();
  stepFly(p, 0, Math.PI / 2, { ...still, forward: 1 }, 1);
  expect(p.y).toBeCloseTo(30);
  expect(p.z).toBeCloseTo(0);
});

test("stepFly up is world up and scales with dt", () => {
  const p = new THREE.Vector3();
  stepFly(p, 1.2, 0.3, { ...still, up: 1 }, 0.5);
  expect(p.toArray().map((v) => +v.toFixed(6))).toEqual([0, 15, 0]);
});

test("stepFly with no input does not move", () => {
  const p = new THREE.Vector3(1, 2, 3);
  stepFly(p, 0.4, 0.2, still, 1);
  expect(p.toArray()).toEqual([1, 2, 3]);
});

test("keepAboveGround lifts a camera that has sunk below the floor", () => {
  const p = new THREE.Vector3(3, 10, 4);
  keepAboveGround(p, 50, 2);
  expect(p.toArray()).toEqual([3, 52, 4]);
});

test("keepAboveGround leaves a camera that is high enough alone", () => {
  const p = new THREE.Vector3(3, 60, 4);
  keepAboveGround(p, 50, 2);
  expect(p.y).toBe(60);
});

test("keepAboveGround holds the camera exactly at the clearance when resting on the floor", () => {
  const p = new THREE.Vector3(0, 52, 0);
  keepAboveGround(p, 50, 2);
  expect(p.y).toBe(52);
});
