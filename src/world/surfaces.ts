import * as THREE from "three";

/**
 * Surface detail without image files: greyscale textures made in code (grass
 * and earth grain, stone walls with mortar, slate courses, tarmac grit), laid
 * on by world position so nothing needs texture coordinates, and centred on
 * mid-grey so they shade a surface's own colour rather than replace it.
 */

export const DETAILS = ["ground", "stone", "slate", "tarmac"] as const;
export type Detail = (typeof DETAILS)[number];

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** Smooth value noise that wraps every `period` cells, so the texture tiles. */
function noise(size: number, period: number, seed: number): Float32Array {
  const r = rng(seed);
  const lattice = Array.from({ length: period * period }, () => r());
  const at = (i: number, j: number) => lattice[(((j % period) + period) % period) * period + (((i % period) + period) % period)];
  const out = new Float32Array(size * size);
  const fade = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * period;
      const fy = (y / size) * period;
      const i = Math.floor(fx);
      const j = Math.floor(fy);
      const u = fade(fx - i);
      const v = fade(fy - j);
      const a = at(i, j) * (1 - u) + at(i + 1, j) * u;
      const b = at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u;
      out[y * size + x] = a * (1 - v) + b * v;
    }
  }
  return out;
}

/** Several octaves of noise, 0 to 1. */
function fbm(size: number, seed: number, base: number, octaves: number): Float32Array {
  const out = new Float32Array(size * size);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const n = noise(size, base << o, seed + o * 101);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

function lum(kind: Detail, size: number): Float32Array {
  const r = rng(kind.length * 977);
  if (kind === "ground") {
    // clumps and fine grain: grass and earth
    const big = fbm(size, 11, 4, 3);
    const fine = fbm(size, 23, 32, 2);
    return big.map((v, i) => 0.5 + (v - 0.5) * 0.9 + (fine[i] - 0.5) * 0.6 + (r() - 0.5) * 0.12);
  }
  if (kind === "tarmac") {
    const fine = fbm(size, 31, 64, 2);
    return fine.map((v) => 0.5 + (v - 0.5) * 0.5 + (r() - 0.5) * 0.25);
  }
  if (kind === "slate") {
    // courses of overlapping slates: a dark line under each course, slates of varied tone
    const out = new Float32Array(size * size);
    const courses = 8;
    const grain = fbm(size, 41, 16, 2);
    const tone: number[] = Array.from({ length: courses * 16 }, () => r());
    for (let y = 0; y < size; y++) {
      const c = Math.floor((y / size) * courses);
      const inCourse = ((y / size) * courses) % 1;
      for (let x = 0; x < size; x++) {
        const across = (x / size) * 8 + (c % 2) * 0.5;
        const slate = Math.floor(across) % 8;
        const edge = Math.min(across % 1, 1 - (across % 1));
        let v = 0.46 + tone[c * 16 + slate] * 0.16 + (grain[y * size + x] - 0.5) * 0.25;
        if (inCourse > 0.9) v -= 0.3; // shadow under the course above
        if (edge < 0.03) v -= 0.15;
        out[y * size + x] = v;
      }
    }
    return out;
  }
  // stone: rough courses of irregular stones with mortar between
  const out = new Float32Array(size * size);
  const rows = 6;
  const grain = fbm(size, 53, 16, 3);
  const tone: number[] = Array.from({ length: rows * 8 }, () => r());
  const widths = Array.from({ length: rows }, () => {
    const cuts = [0];
    while (cuts[cuts.length - 1] < 1) cuts.push(cuts[cuts.length - 1] + 0.18 + r() * 0.22);
    cuts[cuts.length - 1] = 1;
    return cuts;
  });
  for (let y = 0; y < size; y++) {
    const row = Math.floor((y / size) * rows);
    const inRow = ((y / size) * rows) % 1;
    const cuts = widths[row];
    for (let x = 0; x < size; x++) {
      const t = x / size;
      let k = 0;
      while (k < cuts.length - 2 && cuts[k + 1] < t) k++;
      const fromEdge = Math.min(t - cuts[k], cuts[k + 1] - t) * 6;
      const mortar = Math.min(inRow, 1 - inRow) < 0.07 || fromEdge < 0.05;
      const g = grain[y * size + x];
      out[y * size + x] = mortar ? 0.2 + g * 0.1 : 0.45 + tone[row * 8 + (k % 8)] * 0.3 + (g - 0.5) * 0.3;
    }
  }
  return out;
}

const cache = new Map<string, THREE.DataTexture>();

/** A greyscale detail texture, `size` pixels square, tiling, mipmapped. */
export function makeDetail(kind: Detail, size = 256): THREE.DataTexture {
  const key = `${kind}:${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const l = lum(kind, size);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < l.length; i++) {
    const v = Math.max(0, Math.min(255, Math.round(l[i] * 255)));
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  cache.set(key, t);
  return t;
}

/**
 * Lay `texture` over `material` by world position: `metres` across one
 * repeat, `strength` 0 (none) to 1 (full contrast). Faces are mapped by which
 * way they face (walls on the vertical planes, ground and roofs from above),
 * blending between, so nothing needs texture coordinates.
 */
/** Whether surface detail is drawn at all (the low graphics setting turns it off). */
export const detailWanted = (): boolean => {
  try {
    if (new URLSearchParams(globalThis.location?.search ?? "").has("plain")) return false;
    const s = JSON.parse(globalThis.localStorage?.getItem("ardudwy-settings") ?? "{}");
    return s.graphics !== "low";
  } catch {
    return true;
  }
};

export function addDetail(material: THREE.MeshStandardMaterial, texture: THREE.Texture, metres: number, strength: number, from: "above" | "all sides" = "all sides"): void {
  if (!detailWanted()) return;
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    shader.uniforms.detailMap = { value: texture };
    shader.uniforms.detailScale = { value: 1 / metres };
    shader.uniforms.detailStrength = { value: strength };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vDetailPos;\nvarying vec3 vDetailNormal;")
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
        vec4 detailWorld = modelMatrix * vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          detailWorld = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #endif
        vDetailPos = detailWorld.xyz;
        vDetailNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform sampler2D detailMap;\nuniform float detailScale;\nuniform float detailStrength;\nvarying vec3 vDetailPos;\nvarying vec3 vDetailNormal;",
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        {
          vec3 p = vDetailPos * detailScale;
          ${
            from === "above"
              ? "float d = texture2D(detailMap, p.xz).r;" // ground and roads: one look from above is enough
              : `vec3 w = abs(normalize(vDetailNormal));
          w = pow(w, vec3(4.0));
          w /= (w.x + w.y + w.z + 1e-5);
          float d = texture2D(detailMap, p.zy).r * w.x + texture2D(detailMap, p.xz).r * w.y + texture2D(detailMap, p.xy).r * w.z;`
          }
          // fade out with distance, where it would only show as a repeating pattern
          float detailFar = 1.0 - smoothstep(40.0, 220.0, length(vViewPosition));
          diffuseColor.rgb *= mix(1.0, d * 2.0, detailStrength * detailFar);
        }`,
      );
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|detail:${texture.uuid}:${metres}:${strength}:${from}`;
  material.needsUpdate = true;
}
