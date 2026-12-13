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
