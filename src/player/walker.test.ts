import * as THREE from "three";
import { describe, expect, it, test } from "vitest";
import { FATAL_LANDING, SAFE_LANDING, type Walker, fallDamage, followCamera, stepWalker } from "./walker";

const idle = { forward: 0, right: 0, run: false, jump: false };
const flat = () => 10;
const standing = () => ({ pos: new THREE.Vector3(0, 10, 0), vy: 0, grounded: true });

test("walking forward moves along the heading at walking pace", () => {
  const w = standing();
  stepWalker(w, { ...idle, forward: 1 }, 0, 1, flat);
  expect(w.pos.x).toBeCloseTo(0);
  expect(w.pos.z).toBeCloseTo(-2.5); // heading 0 is north, -z
  expect(w.pos.y).toBe(10);
});

test("running is faster", () => {
  const w = standing();
  stepWalker(w, { ...idle, forward: 1, run: true }, 0, 1, flat);
  expect(w.pos.z).toBeCloseTo(-6);
});

test("moving diagonally is no faster than moving straight", () => {
  const w = standing();
  stepWalker(w, { ...idle, forward: 1, right: 1 }, 0, 1, flat);
  expect(Math.hypot(w.pos.x, w.pos.z)).toBeCloseTo(2.5);
});

test("the walker follows rising ground", () => {
  const w = standing();
  const hill = (_x: number, z: number) => 10 - z; // rises to the north
  stepWalker(w, { ...idle, forward: 1 }, 0, 1, hill);
  expect(w.pos.y).toBeCloseTo(12.5);
  expect(w.grounded).toBe(true);
});

test("the walker stays on the ground walking down a gentle slope", () => {
  const w = standing();
  const dip = (_x: number, z: number) => 10 + z * 0.2; // falls gently to the north
  for (let i = 0; i < 10; i++) stepWalker(w, { ...idle, forward: 1 }, 0, 0.1, dip);
  expect(w.pos.y).toBeCloseTo(10 + w.pos.z * 0.2);
  expect(w.grounded).toBe(true);
});

test("a walker in the air falls and lands on the floor", () => {
  const w = { pos: new THREE.Vector3(0, 30, 0), vy: 0, grounded: false };
  stepWalker(w, idle, 0, 0.5, flat);
  expect(w.pos.y).toBeLessThan(30);
  expect(w.grounded).toBe(false);
  for (let i = 0; i < 100; i++) stepWalker(w, idle, 0, 0.05, flat);
  expect(w.pos.y).toBe(10);
  expect(w.vy).toBe(0);
  expect(w.grounded).toBe(true);
});

test("jumping leaves the ground and comes back", () => {
  const w = standing();
  stepWalker(w, { ...idle, jump: true }, 0, 0.1, flat);
  expect(w.pos.y).toBeGreaterThan(10);
  expect(w.grounded).toBe(false);
  let peak = w.pos.y;
  for (let i = 0; i < 100; i++) {
    stepWalker(w, idle, 0, 0.02, flat);
    peak = Math.max(peak, w.pos.y);
  }
  expect(peak).toBeGreaterThan(10.6);
  expect(peak).toBeLessThan(12);
  expect(w.pos.y).toBe(10);
});

test("there is no jumping in mid-air", () => {
  const w = { pos: new THREE.Vector3(0, 30, 0), vy: -1, grounded: false };
  stepWalker(w, { ...idle, jump: true }, 0, 0.01, flat);
  expect(w.vy).toBeLessThan(0);
});

test("the follow camera sits behind and above the walker, looking where they face", () => {
  const cam = followCamera(new THREE.Vector3(100, 10, 50), 0, 0, 5);
  expect(cam.x).toBeCloseTo(100);
  expect(cam.z).toBeCloseTo(55); // 5 m south of a walker facing north
  expect(cam.y).toBeCloseTo(11.3); // just above head height
});

test("looking down raises the follow camera above the walker", () => {
  const cam = followCamera(new THREE.Vector3(0, 10, 0), 0, -Math.PI / 4, 5);
  expect(cam.y).toBeGreaterThan(13.8);
  expect(cam.z).toBeCloseTo(5 * Math.cos(Math.PI / 4));
});

test("the follow camera swings round with the heading", () => {
  const cam = followCamera(new THREE.Vector3(0, 10, 0), -Math.PI / 2, 0, 5); // facing east
  expect(cam.x).toBeCloseTo(-5);
  expect(cam.z).toBeCloseTo(0);
});

test("the follow camera can sit over the walker's right shoulder", () => {
  const cam = followCamera(new THREE.Vector3(0, 10, 0), 0, 0, 5, 0.8); // facing north
  expect(cam.x).toBeCloseTo(0.8); // east is their right
  expect(cam.z).toBeCloseTo(5);
});

test("a pace above one makes the walker quicker", () => {
  const w = standing();
  stepWalker(w, { ...idle, forward: 1, pace: 1.4 }, 0, 1, flat);
  expect(w.pos.z).toBeCloseTo(-3.5);
});

// --- you can't walk up a cliff ---
const ramp = (grade: number) => (_x: number, z: number) => 10 + Math.max(0, -z) * grade; // rising northwards from z = 0

test("a walker climbs a steep street but not a cliff face", () => {
  const street = standing();
  for (let i = 0; i < 120; i++) stepWalker(street, { ...idle, forward: 1 }, 0, 1 / 60, ramp(0.6)); // about 31 degrees
  expect(street.pos.z).toBeLessThan(-4);
  const cliff = standing();
  for (let i = 0; i < 120; i++) stepWalker(cliff, { ...idle, forward: 1 }, 0, 1 / 60, ramp(2)); // about 63 degrees
  expect(cliff.pos.z).toBeGreaterThan(-0.3);
  expect(cliff.pos.y).toBeLessThan(10.5);
});

test("a kerb or a stair is no cliff: you step up it", () => {
  const kerb = (_x: number, z: number) => (z < -1 ? 10.15 : 10);
  const w = standing();
  for (let i = 0; i < 120; i++) stepWalker(w, { ...idle, forward: 1 }, 0, 1 / 60, kerb);
  expect(w.pos.z).toBeLessThan(-2);
  expect(w.pos.y).toBeCloseTo(10.15);
});

test("you can still go down a steep slope", () => {
  const down = (_x: number, z: number) => 30 - Math.max(0, -z) * 2;
  const w = { pos: new THREE.Vector3(0, 30, 0), vy: 0, grounded: true };
  for (let i = 0; i < 120; i++) stepWalker(w, { ...idle, forward: 1 }, 0, 1 / 60, down);
  expect(w.pos.z).toBeLessThan(-3);
});

describe("coming down hard", () => {
  it("does no harm from a small drop, and kills from a high one", () => {
    expect(fallDamage(5)).toBe(0); // a parachute's fall
    expect(fallDamage(SAFE_LANDING)).toBe(0);
    expect(fallDamage((SAFE_LANDING + FATAL_LANDING) / 2)).toBeCloseTo(50);
    expect(fallDamage(FATAL_LANDING)).toBe(100);
    expect(fallDamage(60)).toBe(100);
  });
  it("records how fast the walker hit the ground, once", () => {
    const w: Walker = { pos: new THREE.Vector3(0, 30, 0), vy: 0, grounded: false };
    let landed = 0;
    for (let k = 0; k < 400 && !w.grounded; k++) {
      stepWalker(w, { forward: 0, right: 0, run: false, jump: false }, 0, 1 / 60, () => 0);
      landed = w.landed ?? 0;
    }
    expect(w.grounded).toBe(true);
    expect(landed).toBeGreaterThan(20); // about sqrt(2 g h) from 30 m
    stepWalker(w, { forward: 0, right: 0, run: false, jump: false }, 0, 1 / 60, () => 0);
    expect(w.landed).toBe(0);
  });
});
