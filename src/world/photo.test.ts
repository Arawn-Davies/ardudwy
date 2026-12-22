import * as THREE from "three";
import { expect, test } from "vitest";
import { addPhoto } from "./photo";

const set = () => ({ color: new THREE.Texture(), normal: new THREE.Texture(), roughness: new THREE.Texture() });
const compile = (m: THREE.MeshStandardMaterial) => {
  const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(shader as never, {} as never);
  return shader;
};

test("a photographed material is laid on by world position: colour, roughness and relief", () => {
  const m = new THREE.MeshStandardMaterial();
  addPhoto(m, set(), { metres: 3 });
  const s = compile(m);
  expect(s.vertexShader).toContain("vPhotoPos");
  for (const u of ["photoColor", "photoNormal", "photoRough"]) expect(s.uniforms[u]).toBeDefined();
  expect(s.fragmentShader).toContain("photoNormal");
  expect(s.fragmentShader).toMatch(/normal = normalize\(/); // the relief bends the lighting
  expect(m.customProgramCacheKey()).toContain("photo");
});

test("ground takes only brightness and relief from its photo, keeping its own colour; walls can wash theirs out", () => {
  const ground = new THREE.MeshStandardMaterial();
  addPhoto(ground, set(), { metres: 6, from: "above", colour: "brightness" });
  const g = compile(ground);
  expect(g.fragmentShader).toContain("photoBrightness");
  const wall = new THREE.MeshStandardMaterial();
  addPhoto(wall, set(), { metres: 3, wash: 0.8 });
  expect((compile(wall).uniforms.photoWash as { value: number }).value).toBeCloseTo(0.8);
});

test("two different uses of the same photo compile to different programs", () => {
  const a = new THREE.MeshStandardMaterial();
  const b = new THREE.MeshStandardMaterial();
  const s = set();
  addPhoto(a, s, { metres: 3 });
  addPhoto(b, s, { metres: 3, from: "above" });
  expect(a.customProgramCacheKey()).not.toBe(b.customProgramCacheKey());
});

test("Classic's photographs carry none of ERYRI's: no weathering, cliff rock or packed occlusion", () => {
  const m = new THREE.MeshStandardMaterial();
  addPhoto(m, set(), { metres: 3 });
  const fs = compile(m).fragmentShader;
  expect(fs).not.toMatch(/weathering|cliffColor|0\.52 \+ 0\.48/);
  expect(fs).toMatch(/photoMask\.g \* 1\.4/); // (roughness as it always was)
});

test("ERYRI's scans: weathered, steep ground in cliff rock (three ways), occlusion from the packed map", () => {
  const m = new THREE.MeshStandardMaterial();
  const rock = set();
  addPhoto(m, set(), { metres: 3.8, gain: 7.4, cliff: rock, packed: true, weathering: true });
  const shader = compile(m);
  expect(shader.uniforms.cliffColor.value).toBe(rock.color);
  expect(shader.fragmentShader).toMatch(/weathering/);
  expect(shader.fragmentShader).toMatch(/rock = 1\.0 - smoothstep/);
  expect(shader.fragmentShader).toMatch(/0\.52 \+ 0\.48 \* photoMask\.r/);
  const walls = new THREE.MeshStandardMaterial();
  addPhoto(walls, set(), { metres: 2.8, weathering: true });
  expect(compile(walls).fragmentShader).toMatch(/weathering/); // (weathering alone, a wall's)
  expect(compile(walls).fragmentShader).not.toMatch(/cliffColor/);
});

test("the photographs' graphics memory: each loaded map's pixels, four bytes, a third more for its smaller copies", async () => {
  const { photoBytes } = await import("./photo");
  const sized = (w: number, h: number) => ({ image: { width: w, height: h } });
  expect(photoBytes([{ color: sized(4096, 4096), normal: sized(2048, 2048), roughness: sized(1024, 1024) }])).toBe(Math.round((4096 * 4096 + 2048 * 2048 + 1024 * 1024) * 4 * (4 / 3)));
  expect(photoBytes([{ color: sized(0, 0), normal: { image: undefined }, roughness: sized(1, 1) }])).toBe(Math.round(4 * (4 / 3))); // (not loaded yet: none)
});
