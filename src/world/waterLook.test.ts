import * as THREE from "three";
import { expect, test } from "vitest";
import { LOOKS, lookOf } from "./materials";
import { WATER_GLSL, addWaterLook, createWaterUniforms, groundWindow, windowStale } from "./waterLook";

test("the ground window: heights at its squares' middles, snapped to its step, round the camera", () => {
  const w = groundWindow(1000, -500, (x, z) => x + z * 1000, 8, 32);
  expect(w.x0).toBe(1000 - 4 * 32 + (Math.floor(1000 / 32) * 32 - 1000));
  expect(w.data[0]).toBe(w.x0 + 16 + (w.z0 + 16) * 1000);
  expect(w.data[8 + 3]).toBe(w.x0 + 3.5 * 32 + (w.z0 + 1.5 * 32) * 1000);
  expect(windowStale(w, 1000, -500)).toBe(false);
  expect(windowStale(w, 1000 + 70, -500), "(a quarter of 256 m away: filled again)").toBe(true);
  expect(windowStale(undefined, 0, 0)).toBe(true);
});

test("off the map (no ground there) the window says deep, not NaN", () => {
  const w = groundWindow(0, 0, () => NaN, 4, 32);
  expect([...w.data].every((h) => h === -10000)).toBe(true);
});

test("the water's look patches a web material: waves, Fresnel, glint and depth, shading it itself", () => {
  const m = new THREE.MeshStandardMaterial();
  const u = createWaterUniforms();
  addWaterLook(m, u);
  const shader = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(shader as never, {} as never);
  expect(shader.fragmentShader).toContain("outgoingLight = waterShade(");
  expect(shader.fragmentShader).toContain("groundUnder(uGround");
  expect(shader.vertexShader).toContain("vWaterWorld =");
  for (const k of ["uTime", "uGround", "uGroundK", "uWaterSun", "uWaterSky", "uWaterLight"]) expect(shader.uniforms[k], k).toBe((u as Record<string, unknown>)[k]);
  expect(m.customProgramCacheKey()).toContain("water");
  for (const f of ["waterSlope", "fresnel", "glint", "depth / 8.0"]) expect(WATER_GLSL).toContain(f);
});

test("water is a look of its own, so the native bake tags the lakes with it", () => {
  expect(lookOf("water")).toBe("water");
  expect(LOOKS.water.water).toBe(true);
});

test("the port hands the native renderer the same GLSL and window", async () => {
  const port = await import("../shared/port");
  expect(port.WATER_GLSL).toBe(WATER_GLSL);
  expect(port.look.WATER_WINDOW_SIZE).toBeGreaterThan(0);
  expect(port.look.WATER_WINDOW_STEP).toBeGreaterThan(0);
});

test("the boats bob on the waves the shader draws: its slopes are the gradient of waveHeight, from one table", async () => {
  const { WAVES, waveHeight } = await import("./waterLook");
  for (const { k, a, w } of WAVES) expect(WATER_GLSL).toContain(`s += ${a} * k * cos(dot(k, p) + t * ${w.toFixed(1)});`);
  // the shader's slope formula (sum a k cos) against waveHeight's numerical gradient
  const x = 12.3, z = -45.6, t = 7.8, e = 1e-4;
  const slope = WAVES.reduce((s, { k, a, w }) => [s[0] + a * k[0] * Math.cos(k[0] * x + k[1] * z + t * w), s[1] + a * k[1] * Math.cos(k[0] * x + k[1] * z + t * w)], [0, 0]);
  expect((waveHeight(x + e, z, t) - waveHeight(x - e, z, t)) / (2 * e)).toBeCloseTo(slope[0], 5);
  expect((waveHeight(x, z + e, t) - waveHeight(x, z - e, t)) / (2 * e)).toBeCloseTo(slope[1], 5);
  expect(Math.abs(waveHeight(x, z, t))).toBeLessThan(WAVES.reduce((s, v) => s + v.a, 0));
});
