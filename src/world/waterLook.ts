import * as THREE from "three";
import { WATER_WINDOW_SIZE, WATER_WINDOW_STEP } from "../shared/look";

/**
 * The look of the water, the sea and the lakes alike, in one piece of GLSL both renderers compile (the web
 * game's materials through onBeforeCompile, the native renderer's shader beside the fog's): small waves
 * (moving normals from layered sines and noise), the sky reflected more at grazing angles (Fresnel), the sun's
 * glint, and deeper water darker, shallow lighter, from the ground under it (a window of ground heights
 * round the camera: groundWindow).
 */
/**
 * The waves, one table for the shader's normals and the boats' bobbing (waveHeight): each a sine of amplitude
 * a metres along wavenumber k (per metre, x and z), moving at w radians a second. From the south-west, long
 * swells to short ripples (the short ones break the sun's glint into sparkle); slopes to about 0.2.
 */
export const WAVES: { k: [number, number]; a: number; w: number }[] = [
  { k: [0.2, 0.07], a: 0.35, w: 1.3 },
  { k: [-0.11, 0.17], a: 0.25, w: 1.7 },
  { k: [0.43, -0.29], a: 0.08, w: 2.6 },
  { k: [0.9, 0.6], a: 0.03, w: 3.9 },
  { k: [2.1, -1.3], a: 0.012, w: 6.1 },
  { k: [-1.7, 3.1], a: 0.008, w: 7.3 },
];
const f = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const WAVE_LINES = WAVES.map(({ k, a, w }) => `  k = vec2(${f(k[0])}, ${f(k[1])}); s += ${f(a)} * k * cos(dot(k, p) + t * ${f(w)});`).join("\n");

/** The height of the waves at (x, z) at time t, metres about the still level: what the boats bob on. */
export function waveHeight(x: number, z: number, t: number): number {
  let h = 0;
  for (const { k, a, w } of WAVES) h += a * Math.sin(k[0] * x + k[1] * z + t * w);
  return h;
}

export const WATER_GLSL = `
float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
// the waves' slope (d height / dx, dz) at p at time t: WAVES's sines, and fine noise for the sparkle
vec2 waterSlope(vec2 p, float t) {
  vec2 s = vec2(0.0);
  vec2 k;
${WAVE_LINES}
  vec2 q = p * 1.3 + vec2(t * 0.35, t * 0.21);
  float n0 = wNoise(q);
  s += 0.05 * 1.3 * vec2(wNoise(q + vec2(0.5, 0.0)) - n0, wNoise(q + vec2(0.0, 0.5)) - n0) / 0.5;
  return s;
}
// the ground under p from the window of heights (r: one per texel, k: its west and north edges, 1/step, size);
// -10000 outside it (the open sea: deep)
float groundUnder(highp sampler2D g, vec4 k, vec2 p) {
  vec2 c = (p - k.xy) * k.z - 0.5;
  float n = k.w;
  if (c.x < 0.0 || c.y < 0.0 || c.x > n - 1.0 || c.y > n - 1.0) return -10000.0;
  ivec2 i = ivec2(floor(c));
  ivec2 top = ivec2(int(n) - 1);
  vec2 f = fract(c);
  float a = texelFetch(g, i, 0).r, b = texelFetch(g, min(i + ivec2(1, 0), top), 0).r;
  float d = texelFetch(g, min(i + ivec2(0, 1), top), 0).r, e = texelFetch(g, min(i + ivec2(1, 1), top), 0).r;
  return mix(mix(a, b, f.x), mix(d, e, f.x), f.y);
}
// the water's colour, lit: base its own colour, at world (its surface), seen from eye, the sun's direction,
// the sky's colour, the sun's and the sky's strength (0..1), the time, and the depth to the ground under it
vec3 waterShade(vec3 base, vec3 world, vec3 eye, vec3 sunDir, vec3 sky, float sunK, float ambient, float t, float depth) {
  float dist = length(world - eye);
  float near = 1.0 - smoothstep(150.0, 1500.0, dist);  // (far off, the waves are too fine to see: flat)
  vec2 s = waterSlope(world.xz, t) * near;
  vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
  vec3 v = normalize(eye - world);
  float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  // shallow lighter, deep darker
  vec3 body = base * mix(1.35, 0.55, clamp(depth / 8.0, 0.0, 1.0));
  vec3 lit = body * (vec3(1.0, 0.96, 0.88) * max(dot(n, sunDir), 0.0) * sunK * 0.45 + sky * (0.5 + 0.5 * n.y) * ambient * 0.9 + vec3(0.03));
  vec3 r = reflect(-v, n);
  // (broken into sparkle: only the facets the fine noise tilts right catch it)
  float sparkle = smoothstep(0.55, 0.9, wNoise(world.xz * 3.0 + vec2(t * 0.8, -t * 0.6)));
  float glint = min(pow(max(dot(r, sunDir), 0.0), 900.0) * sunK * 2.5 * sparkle, 0.9) * step(0.0, sunDir.y);
  return mix(lit, sky * (0.35 + 0.65 * ambient), fresnel) + vec3(1.0, 0.95, 0.85) * glint;
}
`;

/** A square of ground heights round (cx, cz), for the water's depth: `size` by `size`, `step` metres apart,
 * texel (i, j) the ground at the middle of its square, from x0, z0 (its west and north edges). */
export type GroundWindow = { data: Float32Array; x0: number; z0: number; step: number; size: number; cx: number; cz: number };

export function groundWindow(cx: number, cz: number, ground: (x: number, z: number) => number, size = WATER_WINDOW_SIZE, step = WATER_WINDOW_STEP): GroundWindow {
  // (snapped to the step, so moving it doesn't shimmer the depths)
  const x0 = Math.floor(cx / step) * step - (size / 2) * step, z0 = Math.floor(cz / step) * step - (size / 2) * step;
  const data = new Float32Array(size * size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const h = ground(x0 + (i + 0.5) * step, z0 + (j + 0.5) * step);
      data[j * size + i] = Number.isFinite(h) ? h : -10000; // (off the map: the open sea, deep)
    }
  return { data, x0, z0, step, size, cx, cz };
}

/** Whether the camera has gone far enough from the window's middle that it's to be filled again. */
export const windowStale = (w: GroundWindow | undefined, cx: number, cz: number): boolean => !w || Math.max(Math.abs(cx - w.cx), Math.abs(cz - w.cz)) > (w.size * w.step) / 4;

/** The water's shared uniforms on the web: the time, the sun and sky, and the ground window. */
export function createWaterUniforms() {
  const tex = new THREE.DataTexture(new Float32Array(1), 1, 1, THREE.RedFormat, THREE.FloatType);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  return {
    uTime: { value: 0 },
    uWaterSun: { value: new THREE.Vector3(0, 1, 0) },
    uWaterSky: { value: new THREE.Color() },
    uWaterLight: { value: new THREE.Vector2(1, 1) },
    uGround: { value: tex as THREE.Texture },
    uGroundK: { value: new THREE.Vector4(0, 0, 1, 1) },
  };
}
export type WaterUniforms = ReturnType<typeof createWaterUniforms>;

/** Put a new ground window into the uniforms. */
export function setGroundWindow(u: WaterUniforms, w: GroundWindow): void {
  const tex = new THREE.DataTexture(w.data, w.size, w.size, THREE.RedFormat, THREE.FloatType);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  u.uGround.value.dispose();
  u.uGround.value = tex;
  u.uGroundK.value.set(w.x0, w.z0, 1 / w.step, w.size);
}

/** Give a web material the water's look (it shades itself: waterShade replaces three's lighting of it). */
export function addWaterLook(material: THREE.MeshStandardMaterial, u: WaterUniforms): void {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWaterWorld;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWaterWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vWaterWorld;
uniform float uTime;
uniform vec3 uWaterSun;
uniform vec3 uWaterSky;
uniform vec2 uWaterLight;
uniform highp sampler2D uGround;
uniform vec4 uGroundK;
${WATER_GLSL}`,
      )
      .replace(
        "#include <opaque_fragment>",
        `outgoingLight = waterShade(diffuseColor.rgb, vWaterWorld, cameraPosition, uWaterSun, uWaterSky, uWaterLight.x, uWaterLight.y, uTime, vWaterWorld.y - groundUnder(uGround, uGroundK, vWaterWorld.xz));
#include <opaque_fragment>`,
      );
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|water`;
  material.needsUpdate = true;
}

/** The web game's one set of water uniforms, shared by the sea and the lakes (main.ts updates it each frame). */
export const WATER = createWaterUniforms();
