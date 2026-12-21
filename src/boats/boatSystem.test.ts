import * as THREE from "three";
import { expect, test } from "vitest";
import { moorings } from "./moorings";
import { createBoats } from "./boatSystem";

const everywhereWet = () => 0.4;

test("the boats are at their moorings, drawn there", () => {
  const scene = new THREE.Group();
  const boats = createBoats((o) => scene.add(o));
  expect(boats.list.length).toBe(moorings.length);
  boats.step(1 / 60, 0, 12 * 60, everywhereWet, -1, { throttle: 0, steer: 0 });
  for (const [i, b] of boats.list.entries()) {
    expect(b.mesh.parent).toBe(scene);
    expect(b.mesh.position.x).toBeCloseTo(moorings[i].x);
    expect(b.mesh.position.z).toBeCloseTo(moorings[i].z);
  }
});

test("near a boat you can board it; the one you're in goes where you steer it, the rest lie at their moorings", () => {
  const boats = createBoats(() => {});
  const m = moorings[1];
  expect(boats.near(m.x + 1, m.z)).toBe(1);
  expect(boats.near(m.x + 40, m.z + 40)).toBe(-1);
  for (let k = 0; k < 300; k++) boats.step(1 / 60, k / 60, 12 * 60, everywhereWet, 1, { throttle: 1, steer: 0 });
  const b = boats.list[1].boat;
  expect(Math.hypot(b.x - m.x, b.z - m.z)).toBeGreaterThan(5);
  expect(Math.hypot(boats.list[0].boat.x - moorings[0].x, boats.list[0].boat.z - moorings[0].z)).toBeLessThan(0.01);
  // your seat goes with it, in it
  const seat = boats.seat(1);
  expect(Math.hypot(seat.x - b.x, seat.z - b.z)).toBeLessThan(3);
  expect(seat.heading).toBeCloseTo(b.heading);
  // and the camera behind it, over the water
  const c = boats.camera(1, b.heading, -0.2);
  expect(Math.hypot(c.x - b.x, c.z - b.z)).toBeGreaterThan(4);
  expect(c.y).toBeGreaterThan(b.y + 1);
});

test("the yacht's sail comes down and goes up again (Space, or A on a controller): down, it motors, astern too", () => {
  const boats = createBoats(() => {});
  const y = moorings.findIndex((m) => m.kind === "yacht");
  const other = moorings.findIndex((m) => m.kind !== "yacht");
  expect(boats.toggleSail(other)).toBeUndefined();
  expect(boats.toggleSail(y)).toBe(false);
  for (let k = 0; k < 120; k++) boats.step(1 / 60, k / 60, 12 * 60, everywhereWet, y, { throttle: -1, steer: 0 });
  expect(boats.list[y].boat.speed).toBeLessThan(0);
  let sail: THREE.Object3D | undefined;
  boats.list[y].mesh.traverse((o) => (o.name === "sail" ? (sail = o) : undefined));
  expect(sail!.visible).toBe(false);
  expect(boats.toggleSail(y)).toBe(true);
  boats.step(1 / 60, 3, 12 * 60, everywhereWet, y, { throttle: 0, steer: 0 });
  expect(sail!.visible).toBe(true);
});
