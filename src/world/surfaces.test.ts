import * as THREE from "three";
import { expect, test } from "vitest";
import { DETAILS, addDetail, makeDetail } from "./surfaces";

const stats = (d: Uint8Array) => {
  let sum = 0, lo = 255, hi = 0;
  for (let i = 0; i < d.length; i += 4) {
    sum += d[i];
    lo = Math.min(lo, d[i]);
    hi = Math.max(hi, d[i]);
  }
  return { mean: sum / (d.length / 4), lo, hi };
};

test.each(DETAILS)("the %s detail is a tileable greyscale texture centred on mid-grey, so it shades without recolouring", (kind) => {
  const t = makeDetail(kind, 128);
  const d = t.image.data as Uint8Array;
  const s = stats(d);
  expect(s.mean).toBeGreaterThan(110);
  expect(s.mean).toBeLessThan(150);
  expect(s.hi - s.lo).toBeGreaterThan(40); // there is detail to see
  expect(t.wrapS).toBe(THREE.RepeatWrapping);
  // it is grey: r = g = b
  for (let i = 0; i < d.length; i += 4 * 97) expect(d[i]).toBe(d[i + 1]);
  // the same every time
  expect(Array.from((makeDetail(kind, 128).image.data as Uint8Array).slice(0, 64))).toEqual(Array.from(d.slice(0, 64)));
});

test("a wall of stones has darker mortar lines between lighter stones", () => {
  const d = makeDetail("stone", 128).image.data as Uint8Array;
  const s = stats(d);
  let dark = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] < s.mean - 40) dark++;
  expect(dark / (d.length / 4)).toBeGreaterThan(0.05);
  expect(dark / (d.length / 4)).toBeLessThan(0.35);
});

test("adding detail to a material changes its shader to sample the texture by world position", () => {
  const m = new THREE.MeshStandardMaterial();
  addDetail(m, makeDetail("ground", 64), 4, 0.5);
  const shader = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(shader as never, {} as never);
  expect(shader.vertexShader).toContain("vDetailPos");
  expect(shader.fragmentShader).toContain("detailMap");
  expect(shader.uniforms.detailMap).toBeDefined();
  expect(m.customProgramCacheKey()).toContain("detail");
});
