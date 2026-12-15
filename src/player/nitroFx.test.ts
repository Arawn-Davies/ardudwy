import * as THREE from "three";
import { expect, test } from "vitest";
import { NITRO_FOV, buildNitroFlames, nitroFov, poseNitroFlames } from "./nitroFx";

test("the flames show only while nitrous burns, glowing, flickering in length", () => {
  const f = buildNitroFlames([[-0.3, 0.3, 1.5], [0.3, 0.3, 1.5]]);
  poseNitroFlames(f, false, 0);
  expect(f.visible).toBe(false);
  poseNitroFlames(f, true, 0.1);
  expect(f.visible).toBe(true);
  let glows = 0;
  f.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m?.emissive && m.emissive.getHex() !== 0) glows++;
  });
  expect(glows).toBeGreaterThanOrEqual(2);
  const lengths = [0.1, 0.17, 0.23].map((t) => (poseNitroFlames(f, true, t), f.children[0].scale.z));
  expect(new Set(lengths.map((l) => l.toFixed(3))).size, "flickering").toBeGreaterThan(1);
});

test("the view widens while it burns and settles back after", () => {
  let fov = 1;
  for (let k = 0; k < 60; k++) fov = nitroFov(fov, true, 1 / 60);
  expect(fov).toBeGreaterThan(1 + (NITRO_FOV - 1) * 0.9);
  for (let k = 0; k < 90; k++) fov = nitroFov(fov, false, 1 / 60);
  expect(fov).toBeLessThan(1.01);
});
