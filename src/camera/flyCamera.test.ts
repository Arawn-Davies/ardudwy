import * as THREE from "three";
import { expect, test } from "vitest";
import { keepAboveGround, stepFly } from "./flyCamera";

const still = { forward: 0, right: 0, up: 0, boost: false };

test("stepFly moves forward along yaw (yaw 0 looks north, -z)", () => {
  const p = new THREE.Vector3();
  stepFly(p, 0, 0, { ...still, forward: 1 }, 1);
  expect(p.x).toBeCloseTo(0);
  expect(p.z).toBeCloseTo(-22);
});

test("stepFly boost is 5x", () => {
  const p = new THREE.Vector3();
  stepFly(p, 0, 0, { ...still, forward: 1, boost: true }, 1);
  expect(p.z).toBeCloseTo(-110);
});

test("stepFly right at yaw 0 is east (+x)", () => {
  const p = new THREE.Vector3();
  stepFly(p, 0, 0, { ...still, right: 1 }, 1);
  expect(p.x).toBeCloseTo(22);
  expect(p.z).toBeCloseTo(0);
});

test("stepFly forward follows pitch", () => {
  const p = new THREE.Vector3();
  stepFly(p, 0, Math.PI / 2, { ...still, forward: 1 }, 1);
  expect(p.y).toBeCloseTo(22);
  expect(p.z).toBeCloseTo(0);
});

test("stepFly up is world up and scales with dt", () => {
  const p = new THREE.Vector3();
  stepFly(p, 1.2, 0.3, { ...still, up: 1 }, 0.5);
  expect(p.toArray().map((v) => +v.toFixed(6))).toEqual([0, 11, 0]);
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

// --- easing: the free camera builds up speed, and stops when you let go ---
const fly = (p: THREE.Vector3, v: THREE.Vector3, input: typeof still, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) stepFly(p, 0, 0, input, 1 / 60, v);
};

test("pushing forward, the camera gathers speed over about a second rather than leaping to it", () => {
  const p = new THREE.Vector3();
  const v = new THREE.Vector3();
  fly(p, v, { ...still, forward: 1 }, 0.1);
  expect(v.length()).toBeLessThan(22 * 0.3);
  fly(p, v, { ...still, forward: 1 }, 1.5);
  expect(v.length()).toBeGreaterThan(22 * 0.9);
  expect(v.length()).toBeLessThanOrEqual(22 + 1e-6);
});

test("letting go, it stops at once: the camera moves only while a key's held", () => {
  const p = new THREE.Vector3();
  const v = new THREE.Vector3(0, 0, -22);
  fly(p, v, still, 1 / 60);
  expect(v.length()).toBe(0);
  const at = p.clone();
  fly(p, v, still, 1);
  expect(p.distanceTo(at)).toBe(0);
});

test("letting go of one key, it stops that way only (still turning right while it stops going forward)", () => {
  const p = new THREE.Vector3();
  const v = new THREE.Vector3();
  fly(p, v, { ...still, forward: 1, right: 1 }, 2);
  fly(p, v, { ...still, right: 1 }, 1 / 60);
  expect(Math.abs(v.z), "forward (north, -z): stopped").toBeLessThan(1e-6);
  expect(v.x, "right (east): still going").toBeGreaterThan(20);
});

test("the keys flying free: W A S D move, Space up, Shift down, C faster", async () => {
  const { flyInput } = await import("./flyCamera");
  const held = (...k: string[]) => new Set(k);
  expect(flyInput(held("KeyW", "KeyD"))).toEqual({ forward: 1, right: 1, up: 0, boost: false });
  expect(flyInput(held("Space")).up).toBe(1);
  expect(flyInput(held("ShiftLeft")).up).toBe(-1);
  expect(flyInput(held("ShiftRight")).up).toBe(-1);
  expect(flyInput(held("KeyC"))).toEqual({ forward: 0, right: 0, up: 0, boost: true });
  expect(flyInput(held("KeyS", "KeyA", "KeyC", "Space"))).toEqual({ forward: -1, right: -1, up: 1, boost: true });
});

test("flying free on a controller (the web game's pad, sent as keys): the stick moves, A up, B down, L3 faster", async () => {
  const { flyInput } = await import("./flyCamera");
  const fromPad = new Set(["KeyC", "ShiftLeft", "Space"]);
  expect(flyInput(new Set(["KeyC"]), { x: 0, y: 0 }, fromPad)).toEqual({ forward: 0, right: 0, up: -1, boost: false });
  expect(flyInput(new Set(["ShiftLeft"]), { x: 0, y: 0 }, fromPad)).toEqual({ forward: 0, right: 0, up: 0, boost: true });
  expect(flyInput(new Set(), { x: 0.5, y: 1 }, new Set())).toEqual({ forward: 1, right: 0.5, up: 0, boost: false });
});

test("the free camera flies at God Mode's fly speed: twice it, twice as far", () => {
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  stepFly(a, 0, 0, { forward: 1, right: 0, up: 0, boost: false }, 1);
  stepFly(b, 0, 0, { forward: 1, right: 0, up: 0, boost: false, pace: 2 }, 1);
  expect(b.z).toBeCloseTo(a.z * 2);
});
