import { expect, test } from "vitest";
import * as THREE from "three";
import { DRIVE_PITCH, HOLD, LAG_MOST, createDriveView, createFlightView, createTrail, createWalkView, driveTilt } from "./followView";

const run = (n: number, f: () => void) => { for (let i = 0; i < n; i++) f(); };
const at = (heading: number, speed = 15, slope = 0) => ({ heading, speed, slope });

test("driving: the car turns first and the camera swings round after it, and ends up behind it", () => {
  const v = createDriveView();
  v.step(at(0), -0.15, 1 / 60);
  const turned = v.step(at(0.3), -0.15, 1 / 60);
  expect(turned.yaw).toBeGreaterThan(0);
  expect(turned.yaw).toBeLessThan(0.1);
  let end = turned;
  run(120, () => (end = v.step(at(0.3), -0.15, 1 / 60)));
  expect(end.yaw).toBeCloseTo(0.3, 2);
});

test("in a spin the camera never falls further behind than its most", () => {
  const v = createDriveView();
  let heading = 0, out = v.step(at(0), -0.15, 1 / 60);
  run(60, () => (out = v.step(at((heading += 0.2)), -0.15, 1 / 60)));
  expect(heading - out.yaw).toBeLessThanOrEqual(LAG_MOST + 1e-9);
});

test("the camera's swing is the same at 30 and 60 frames a second, and takes the short way round", () => {
  const swing = (fps: number) => {
    const v = createDriveView();
    let heading = 3, out = v.step(at(heading), -0.15, 1 / fps).yaw;
    run(fps, () => (out = v.step(at(Math.atan2(Math.sin(heading += 0.5 / fps), Math.cos(heading))), -0.15, 1 / fps).yaw));
    return out;
  };
  expect(swing(30)).toBeCloseTo(swing(60), 6);
  expect(Math.cos(swing(60) - 3.5)).toBeGreaterThan(0.98);
});

test("driving, a look round holds, then settles back behind the car once you leave it and you're moving", () => {
  const v = createDriveView();
  v.step(at(0), -0.15, 1 / 60);
  v.look(1);
  let out = v.step(at(0), 0.1, 1 / 60);
  run(Math.floor(HOLD * 60) - 3, () => (out = v.step(at(0), out.pitch, 1 / 60)));
  expect(out.yaw).toBeCloseTo(1);
  expect(out.pitch).toBeCloseTo(0.1);
  run(180, () => (out = v.step(at(0), out.pitch, 1 / 60)));
  expect(out.yaw).toBeCloseTo(0, 1);
  expect(out.pitch).toBeCloseTo(DRIVE_PITCH, 1);
});

test("stood still, a look round stays where you put it", () => {
  const v = createDriveView();
  v.step(at(0, 0), -0.15, 1 / 60);
  v.look(1);
  let out = v.step(at(0, 0), -0.4, 1 / 60);
  run(600, () => (out = v.step(at(0, 0), out.pitch, 1 / 60)));
  expect(out.yaw).toBeCloseTo(1);
  expect(out.pitch).toBeCloseTo(-0.4);
});

test("at speed it's further back and wider; up a hill it tilts up with the car, part way", () => {
  const v = createDriveView();
  let slow = v.step(at(0, 0), -0.15, 1 / 60);
  run(300, () => (slow = v.step(at(0, 0), -0.15, 1 / 60)));
  let fast = slow;
  run(300, () => (fast = v.step(at(0, 35, 0.2), -0.15, 1 / 60)));
  expect(slow.back).toBeCloseTo(1);
  expect(fast.back).toBeGreaterThan(1.08);
  expect(fast.wide).toBeGreaterThan(1.04);
  expect(fast.tilt).toBeGreaterThan(0.05);
  expect(fast.tilt).toBeLessThan(0.2);
});

test("on foot, walking sideways doesn't turn the view at once; left alone it drifts round behind you, gently", () => {
  const v = createWalkView();
  let yaw = 0;
  run(30, () => (yaw += v.step(1, 0, 1 / 60)));
  expect(yaw).toBe(0);
  run(180, () => (yaw += v.step(1, 0, 1 / 60)));
  expect(yaw).toBeLessThan(-0.2); // (right is a negative turn)
  expect(yaw).toBeGreaterThan(-1.6);
  v.look(); // (the mouse moved: yours again)
  expect(v.step(1, 0, 1 / 60)).toBe(0);
});

test("on foot, stood still or walking straight on or back, the view never turns itself", () => {
  const v = createWalkView();
  for (const [r, f] of [[0, 0], [0, 1], [0, -1]]) run(300, () => expect(Math.abs(v.step(r, f, 1 / 60))).toBe(0));
});

test("the trail follows a runner a little behind, takes a step up smoothly, and catches up when they stop", () => {
  const t = createTrail(14, 10, 0.4, 0.5);
  let p = { x: 0, y: 0, z: 0 }, out = t.step(p, 1 / 60);
  run(60, () => (out = t.step((p = { ...p, x: p.x + 0.1 }), 1 / 60)));
  expect(p.x - out.x).toBeGreaterThan(0.1);
  expect(p.x - out.x).toBeLessThanOrEqual(0.4 + 1e-9);
  out = t.step((p = { ...p, y: 0.2 }), 1 / 60);
  expect(out.y).toBeLessThan(0.06);
  run(120, () => (out = t.step(p, 1 / 60)));
  expect(out.x).toBeCloseTo(p.x, 3);
  expect(out.y).toBeCloseTo(0.2, 3);
});

test("put somewhere else, the trail's there at once", () => {
  const t = createTrail(14, 10, 0.4, 0.5);
  t.step({ x: 0, y: 0, z: 0 }, 1 / 60);
  expect(t.step({ x: 50, y: 9, z: 0 }, 1 / 60)).toEqual({ x: 50, y: 9, z: 0 });
});

test("driving, you can look from nearly overhead down to low behind, up at the sky", () => {
  expect(driveTilt(-3)).toBeLessThan(-1.2);
  expect(driveTilt(3)).toBeGreaterThan(0.45);
  expect(driveTilt(-0.4)).toBe(-0.4);
});

const F = () => new THREE.Vector3(0, 0, -1), U = () => new THREE.Vector3(0, 1, 0);

test("flying, the view's straight along the nose until you turn it; then right round, over the top and underneath", () => {
  const v = createFlightView();
  expect(v.step(F(), U(), 1 / 60).distanceTo(F())).toBeLessThan(1e-9);
  v.look(Math.PI / 2, 0); // (a quarter turn to the left)
  expect(v.step(F(), U(), 1 / 60).distanceTo(new THREE.Vector3(-1, 0, 0))).toBeLessThan(1e-6);
  v.look(Math.PI / 2, 0);
  expect(v.step(F(), U(), 1 / 60).z, "looking back past its tail").toBeCloseTo(1, 5);
  v.look(Math.PI, -9);
  expect(v.step(F(), U(), 1 / 60).y, "from overhead").toBeLessThan(-0.95);
  v.look(0, 9);
  expect(v.step(F(), U(), 1 / 60).y, "from underneath").toBeGreaterThan(0.95);
});

test("flying, the view turns with the aircraft whatever way up it is, and settles back behind it when left alone", () => {
  const v = createFlightView();
  const nose = new THREE.Vector3(0, 1, 0), roof = new THREE.Vector3(0, 0, 1); // (straight up, in a loop)
  v.look(0.5, 0);
  const d = v.step(nose.clone(), roof.clone(), 1 / 60);
  expect(d.length()).toBeCloseTo(1, 6);
  expect(d.dot(nose)).toBeCloseTo(Math.cos(0.5), 5);
  let out = d;
  run(Math.floor(HOLD * 60) - 3, () => (out = v.step(F(), U(), 1 / 60)));
  expect(out.dot(F())).toBeCloseTo(Math.cos(0.5), 4);
  run(240, () => (out = v.step(F(), U(), 1 / 60)));
  expect(out.dot(F())).toBeGreaterThan(0.999);
});
