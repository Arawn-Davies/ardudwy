import * as THREE from "three";
import { expect, test } from "vitest";
import { CAR_LENGTH, CEILING, FLOOR, INNER_HALF_WIDTH, PLAYER_SEAT, SEAT_HEIGHT, RIDING_NEAR, carPose, keepInCarriage, passengerSeats, ridingCamera, seatInWorld, seatsIn } from "./carriage";

type Pose = { x: number; y: number; z: number; heading: number };
/** A world point in the car's own frame (as its mesh is placed: at the pose, turned by its heading). */
export function toLocal(pose: Pose, p: { x: number; y: number; z: number }) {
  const dx = p.x - pose.x, dz = p.z - pose.z, c = Math.cos(pose.heading), s = Math.sin(pose.heading);
  return { x: dx * c - dz * s, y: p.y - pose.y, z: dx * s + dz * c };
}

test("seats come in bays of 2+2 facing each other, with an aisle down the middle", () => {
  const seats = seatsIn(false);
  expect(seats.length).toBeGreaterThanOrEqual(32);
  for (const s of seats) expect(Math.abs(s.x)).toBeGreaterThan(0.35); // (the aisle clear)
  expect(new Set(seats.map((s) => s.facing))).toEqual(new Set([1, -1]));
  for (const s of seats) expect(Math.abs(Math.abs(s.z) - (CAR_LENGTH - 0.6) / 4)).toBeGreaterThan(0.9); // (the doorways clear)
  expect(seatsIn(true).length).toBeLessThan(seats.length); // (the cab takes the front car's nose)
});

test("each car carries 3 to 14 passengers, the same people every time for a service, never in the player's seat", () => {
  const n = seatsIn(false).length;
  for (const svc of ["1A01", "2B17", "1J99"])
    for (const car of [0, 1]) {
      const a = passengerSeats(svc, car, n, PLAYER_SEAT);
      expect(a.length).toBeGreaterThanOrEqual(3);
      expect(a.length).toBeLessThanOrEqual(14);
      expect(new Set(a).size).toBe(a.length);
      expect(a).not.toContain(PLAYER_SEAT);
      expect(passengerSeats(svc, car, n, PLAYER_SEAT)).toEqual(a);
    }
  expect(passengerSeats("1A01", 0, n)).not.toEqual(passengerSeats("2B17", 0, n));
});

test("a seat is carried with the car: turned with its heading, at seat height", () => {
  const seat = { x: 1, z: 2, facing: 1 as const };
  const p = seatInWorld({ x: 100, y: 5, z: 200, heading: Math.PI / 2 }, seat);
  expect(p.y).toBeCloseTo(5 + SEAT_HEIGHT);
  expect(Math.hypot(p.x - 100, p.z - 200)).toBeCloseTo(Math.hypot(1, 2));
  const back = toLocal({ x: 100, y: 5, z: 200, heading: Math.PI / 2 }, p);
  expect(back.x).toBeCloseTo(1);
  expect(back.z).toBeCloseTo(2);
  const q = seatInWorld({ x: 100, y: 5, z: 200, heading: 0 }, seat);
  expect(p.heading - q.heading).toBeCloseTo(Math.PI / 2);
});

test("a camera is kept inside the carriage: not through the side, the end, the roof or the floor", () => {
  const pose = { x: 0, y: 0, z: 0, heading: 0.7 };
  const far = keepInCarriage(pose, { x: 40, y: 20, z: -40 });
  const local = toLocal(pose, far);
  expect(Math.abs(local.x)).toBeLessThanOrEqual(INNER_HALF_WIDTH - 0.25 + 1e-6);
  expect(Math.abs(local.z)).toBeLessThanOrEqual((CAR_LENGTH - 0.6) / 2 - 0.25 + 1e-6);
  expect(far.y).toBeLessThanOrEqual(pose.y + CEILING - 0.25 + 1e-6);
  expect(keepInCarriage(pose, { x: 0, y: -10, z: 0 }).y).toBeGreaterThanOrEqual(pose.y + FLOOR + 0.25 - 1e-6);
  const inside = { x: 0.2, y: 2, z: 1 };
  const kept = keepInCarriage(pose, inside);
  expect(kept.x).toBeCloseTo(inside.x);
  expect(kept.y).toBeCloseTo(inside.y);
  expect(kept.z).toBeCloseTo(inside.z); // (inside already: untouched)
});

test("riding, the camera stays inside the car whichever way you look, and looks the way you turn", () => {
  const pose = { x: 50, y: 4, z: -30, heading: 1.2 };
  const at = seatInWorld(pose, seatsIn(false)[PLAYER_SEAT]);
  for (let yaw = 0; yaw < 2 * Math.PI; yaw += 0.4)
    for (const pitch of [-1.4, -0.5, 0, 0.5, 1.4]) {
      const c = ridingCamera(pose, at, yaw, pitch);
      const l = toLocal(pose, c);
      expect(Math.abs(l.x)).toBeLessThan(INNER_HALF_WIDTH);
      expect(Math.abs(l.z)).toBeLessThan((CAR_LENGTH - 0.6) / 2);
      expect(c.y).toBeGreaterThan(pose.y + FLOOR);
      expect(c.y).toBeLessThan(pose.y + CEILING);
    }
  const c = ridingCamera(pose, at, 0, 0);
  expect(Math.hypot(c.x - at.x, c.z - at.z)).toBeGreaterThan(0.3); // (behind you, not in your head)
  // far enough off every wall, floor and ceiling that the near plane's corners (RIDING_NEAR, 60° up, 16:9) don't cut it
  const halfH = RIDING_NEAR * Math.tan(Math.PI / 6), corner = Math.hypot(RIDING_NEAR, halfH, halfH * (16 / 9));
  for (let yaw = 0; yaw < 2 * Math.PI; yaw += 0.4)
    for (const pitch of [-1.4, 0, 1.4]) {
      const q = ridingCamera(pose, at, yaw, pitch), l = toLocal(pose, q);
      expect(INNER_HALF_WIDTH - Math.abs(l.x)).toBeGreaterThan(corner);
      expect(CEILING - l.y).toBeGreaterThan(corner);
      expect(l.y - FLOOR).toBeGreaterThan(corner);
    }
});

test("a car mesh's own placement is its pose: a seat from it lands where the mesh puts that seat", async () => {
  const THREE = await import("three");
  const g = new THREE.Group();
  g.position.set(12, 4.3, -7);
  g.rotation.y = 2.2;
  g.updateMatrixWorld(true);
  const seat = seatsIn(false)[5];
  const want = g.localToWorld(new THREE.Vector3(seat.x, SEAT_HEIGHT, seat.z));
  const got = seatInWorld(carPose(g), seat);
  expect(got.x).toBeCloseTo(want.x);
  expect(got.y).toBeCloseTo(want.y);
  expect(got.z).toBeCloseTo(want.z);
});

test("a seated life-size passenger's feet reach the carriage's floor, no lower", async () => {
  const { buildHumanFigure, SEATED_DROP } = await import("../npc/human");
  const f = buildHumanFigure(3);
  f.seat();
  f.group.position.y = SEAT_HEIGHT - SEATED_DROP;
  f.group.updateMatrixWorld(true);
  const feet = new THREE.Box3().setFromObject(f.group).min.y;
  expect(feet).toBeGreaterThan(FLOOR - 0.03);
  expect(feet).toBeLessThan(FLOOR + 0.08);
});
