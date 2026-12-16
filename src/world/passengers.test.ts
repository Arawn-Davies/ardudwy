import * as THREE from "three";
import { expect, test } from "vitest";
import { CAR_LENGTH, PLAYER_SEAT, passengerSeats, seatsIn } from "./carriage";
import { createPassengers } from "./passengers";

const placed = (parent: THREE.Object3D) =>
  parent.children.filter((c) => c.visible).map((c) => `${c.position.x.toFixed(2)},${c.position.z.toFixed(2)}`).sort();

test("passengers sit only in cars within 150 m, never more than the pool, the same people for a service", () => {
  const parent = new THREE.Group();
  const p = createPassengers(parent, 32);
  const trains = [{ cars: [0, 0], service: "1A01" }, { cars: [0, 0], service: "2B17" }];
  const at = [{ x: 0, z: 0 }, { x: 1000, z: 0 }]; // (the second train far off)
  const pose = (k: number, car: number) => ({ x: at[k].x, y: 0, z: at[k].z + car * CAR_LENGTH, heading: 0 });
  p.update(trains, pose, { x: 0, z: 0 });
  const near = passengerSeats("1A01", 0, seatsIn(true).length).length + passengerSeats("1A01", 1, seatsIn(false).length, PLAYER_SEAT).length;
  expect(p.shown()).toBe(Math.min(near, 32));
  const first = placed(parent);
  p.update(trains, pose, { x: 0, z: 0 });
  expect(placed(parent)).toEqual(first);
  for (const c of parent.children) if (c.visible) expect(Math.hypot(c.position.x, c.position.z)).toBeLessThan(150 + CAR_LENGTH);
});

test("a train moved away takes its passengers out of sight with it", () => {
  const parent = new THREE.Group();
  const p = createPassengers(parent, 32);
  const trains = [{ cars: [0, 0], service: "1A01" }];
  let x = 0;
  const pose = (_k: number, car: number) => ({ x, y: 0, z: car * CAR_LENGTH, heading: 0 });
  p.update(trains, pose, { x: 0, z: 0 });
  expect(p.shown()).toBeGreaterThan(0);
  x = 5000;
  p.update(trains, pose, { x: 0, z: 0 });
  expect(p.shown()).toBe(0);
  expect(placed(parent)).toEqual([]);
});

test("a finished train carries nobody", () => {
  const parent = new THREE.Group();
  const p = createPassengers(parent, 32);
  p.update([{ cars: [0, 0], service: "1A01", done: true }], () => ({ x: 0, y: 0, z: 0, heading: 0 }), { x: 0, z: 0 });
  expect(p.shown()).toBe(0);
});

test("walking past, so the nearer car changes, nobody is rebuilt: each figure stays with its person", () => {
  const parent = new THREE.Group();
  const p = createPassengers(parent, 64);
  const trains = [{ cars: [0, 0], service: "1A01" }];
  const pose = (_k: number, car: number) => ({ x: 0, y: 0, z: car * CAR_LENGTH, heading: 0 });
  p.update(trains, pose, { x: 0, z: -40 }); // (the front car nearer)
  const before = new Set(parent.children);
  p.update(trains, pose, { x: 0, z: 60 }); // (the back car nearer now)
  expect(new Set(parent.children)).toEqual(before);
});

test("whichever car you board, your seat in it is free: nobody sits in PLAYER_SEAT in either car", () => {
  const parent = new THREE.Group();
  const p = createPassengers(parent, 64);
  const seatAt = (car: number) => {
    const st = seatsIn(car === 0)[PLAYER_SEAT];
    return `${st.x.toFixed(2)},${(st.z + car * CAR_LENGTH).toFixed(2)}`;
  };
  for (const svc of ["1A01", "2B17", "1J99", "1H44", "2C08"]) {
    for (const c of parent.children) c.visible = false;
    p.update([{ cars: [0, 0], service: svc }], (_k, car) => ({ x: 0, y: 0, z: car * CAR_LENGTH, heading: 0 }), { x: 0, z: 0 });
    for (const car of [0, 1]) expect(placed(parent)).not.toContain(seatAt(car));
  }
});
