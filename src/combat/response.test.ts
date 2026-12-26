import * as THREE from "three";
import { expect, test } from "vitest";
import { dispatch, response } from "./response";

test("response escalates, switches to interceptors aloft and stands down", () => {
  expect(dispatch(2, false)).toEqual([]);
  expect(dispatch(3, false)).toEqual(["helicopter"]);
  expect(dispatch(4, false)).toContain("tank");
  expect(dispatch(5, true)).toEqual(["fighter", "fighter"]);
  const scene = new THREE.Scene();
  const units = response(scene, () => 0);
  const target = { x: 0, y: 0, z: 0 };
  let hits = 0;
  const step = (level: number, t: number, air = false) =>
    units.update(
      level,
      target,
      air,
      false,
      t,
      1 / 30,
      (x, z) => ({ x, z }),
      () => true,
      () => hits++,
    );
  for (let i = 0; i < 300; i++) step(5, i / 30);
  expect(hits).toBeGreaterThan(0);
  expect(units.markers()[0].shape).toBe("search");
  expect(scene.children.filter((o) => o.visible)).toHaveLength(3);
  target.y = 300;
  step(5, 10, true);
  expect(scene.children.filter((o) => o.visible)).toHaveLength(2);
  step(0, 11);
  expect(scene.children.some((o) => o.visible)).toBe(false);
  expect(units.markers()).toEqual([]);
});

test("search stays at last sighting while hidden", () => {
  const r = response(new THREE.Scene(), () => 0);
  for (const x of [1, 10])
    r.update(
      2,
      { x, y: 0, z: 2 },
      false,
      x === 1,
      1,
      0.01,
      (x, z) => ({ x, z }),
      () => false,
      () => {},
    );
  expect(r.markers()[0]).toMatchObject({ x: 1, z: 2, shape: "search" });
});
