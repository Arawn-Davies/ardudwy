import * as THREE from "three";
import { expect, test } from "vitest";
import { followCamera, stepWalker } from "./walker";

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
