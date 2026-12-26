import * as THREE from "three";
import { describe, expect, it, test } from "vitest";
import { CHASE_LIFT, FATAL_LANDING, RIDE_DISTANCE, RIDE_LIFT, SAFE_LANDING, type Walker, chaseCamera, fallDamage, followCamera, stepWalker } from "./walker";
import { CHASE_DISTANCE } from "./car";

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
  expect(cam.y).toBeCloseTo(11.6); // at a life-size walker's eyes, 1.6 m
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

describe("in the water: wading in the shallows, swimming out of your depth", () => {
  const sea = 0.4;
  it("on dry ground you stand on it; in the shallows on the bed, wading", async () => {
    const { swimFloor } = await import("./walker");
    expect(swimFloor(5, undefined, sea)).toEqual({ floor: 5, swimming: false });
    expect(swimFloor(-0.1, sea, sea)).toEqual({ floor: -0.1, swimming: false });
  });
  it("out of your depth in the sea, you swim: head and shoulders out, feet SWIM_SINK under the surface", async () => {
    const { swimFloor, SWIM_SINK } = await import("./walker");
    expect(swimFloor(-4, sea, sea)).toEqual({ floor: sea - SWIM_SINK, swimming: true });
  });
  it("in a lake, the reservoir or a river (whose bed the survey doesn't see), you swim", async () => {
    const { swimFloor, SWIM_SINK } = await import("./walker");
    expect(swimFloor(50, 50, sea)).toEqual({ floor: 50 - SWIM_SINK, swimming: true });
  });
  it("swimming, you go slowly and can't jump; walked in, you don't drop to the bottom", async () => {
    const { SWIM_PACE, SWIM_SINK, swimFloor } = await import("./walker");
    const w: Walker = { pos: new THREE.Vector3(0, -0.9, 0), vy: 0, grounded: true };
    const floor = (_x: number, z: number) => swimFloor(z < -5 ? -4 : 1, z < -5 ? sea : undefined, sea).floor;
    for (let k = 0; k < 600; k++) stepWalker(w, { ...idle, forward: 1, jump: true, pace: SWIM_PACE, swimming: w.pos.z < -5 }, 0, 1 / 60, floor);
    expect(w.pos.y).toBeCloseTo(sea - SWIM_SINK, 1);
    expect(w.pos.z).toBeLessThan(-6);
    expect(SWIM_PACE).toBeLessThan(0.5);
  });
});

test("swimming to a bank no higher than the water's surface and a step, you haul yourself out", async () => {
  const { SWIM_SINK } = await import("./walker");
  const w: Walker = { pos: new THREE.Vector3(0, 10 - SWIM_SINK, 0), vy: 0, grounded: true };
  const floor = (_x: number, z: number) => (z < -1 ? 10 : 10 - SWIM_SINK);
  for (let k = 0; k < 300; k++) stepWalker(w, { ...idle, forward: 1, swimming: floor(w.pos.x, w.pos.z) < 10 }, 0, 1 / 60, floor);
  expect(w.pos.z).toBeLessThan(-2);
  expect(w.pos.y).toBeCloseTo(10, 1);
  // a quay wall far above the water: no
  const q: Walker = { pos: new THREE.Vector3(0, 10 - SWIM_SINK, 0), vy: 0, grounded: true };
  const quay = (_x: number, z: number) => (z < -1 ? 13 : 10 - SWIM_SINK);
  for (let k = 0; k < 300; k++) stepWalker(q, { ...idle, forward: 1, swimming: true }, 0, 1 / 60, quay);
  expect(q.pos.z).toBeGreaterThan(-1.1);
});

test("never below the bottom, and out on a lake's bank where it stands above the water", async () => {
  const { swimFloor, SWIM_SINK } = await import("./walker");
  const sea = 0.4;
  // the sea 0.7 m deep: out of your depth (past 0.6), but your feet on the bottom, not 0.05 m under it
  expect(swimFloor(sea - 0.7, sea, sea).floor).toBeCloseTo(Math.max(sea - 0.7, sea - SWIM_SINK), 6);
  // a lake's bank inside its outline, 0.3 m above the water: standing on it, not swimming under it
  expect(swimFloor(50.3, 50, sea)).toEqual({ floor: 50.3, swimming: false });
});

test("driving, the camera sits well back and up, so you see the road ahead over the car", () => {
  const cam = chaseCamera(new THREE.Vector3(0, 10, 0), 0, 0, CHASE_DISTANCE, CHASE_LIFT); // facing north
  expect(cam.z).toBeGreaterThanOrEqual(9); // (it was 6.5: the bonnet filled the view)
  expect(cam.y - 10).toBeGreaterThanOrEqual(2.3);
});

test("riding a bus or coach, the camera clears the whole vehicle, behind and above it", () => {
  const cam = chaseCamera(new THREE.Vector3(0, 10, 0), 0, 0, RIDE_DISTANCE, RIDE_LIFT);
  expect(cam.z).toBeGreaterThanOrEqual(14); // (a coach is 12 m long: from its middle, well behind its back)
  expect(cam.y - 10).toBeGreaterThanOrEqual(3.5); // (over its roof)
});

test("the canopy eases into a slow descent at both frame rates", () => {
  for (const fps of [30,60]) {
    const w = { pos:new THREE.Vector3(0,100,0), vy:0, grounded:false };
    for (let i=0;i<fps*2;i++) stepWalker(w,{...idle,parachute:true},0,1/fps,flat);
    expect(w.vy).toBeCloseTo(-3.6,2);
    expect(w.pos.y).toBeCloseTo(93.6,0);
  }
});

test("super jump and moon gravity combine without affecting ordinary jumps", () => {
  function launch(superJump: boolean, moonGravity: boolean) {
    const w = standing();
    stepWalker(w, { ...idle, jump: true, superJump, moonGravity }, 0, 0.1, flat);
    return w.vy;
  }
  expect(launch(false, false)).toBeCloseTo(4);
  expect(launch(true, false)).toBeCloseTo(16);
  expect(launch(false, true)).toBeCloseTo(6 - 2 / 6);
  expect(launch(true, true)).toBeCloseTo(18 - 2 / 6);
});
