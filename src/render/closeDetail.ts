import type { MeshStandardMaterial } from "three";

/** Object-space patterns stay attached to spinning wheels and moving joints.
 * Filter each frequency by its projected footprint before it can shimmer. */
export const CLOSE_DETAIL_GLSL = `
float textileThread(float phase) {
  float fade = 1.0 - smoothstep(0.18, 0.48, fwidth(phase));
  return fade * cos(6.2831853 * phase);
}
float stoneGrain(vec2 uv) {
  vec2 q = floor(uv);
  vec2 f = fract(uv);
  f *= f * (3.0 - 2.0 * f);
  vec4 cell = dot(q, vec2(1.0, 157.0)) + vec4(0.0, 1.0, 157.0, 158.0);
  vec4 v = fract(sin(cell) * 43758.5453);
  return mix(mix(v.x, v.y, f.x), mix(v.z, v.w, f.x), f.y) - 0.5;
}
// Linear light from a smoked tail lens or a cool white projector.
// Keep the reflector visible between the two illuminated light guides.
vec3 lensEmission(vec3 p, float optics) {
  if (p.z > 0.0) {
    float guide = smoothstep(0.32, 1.28, optics);
    return vec3(1.0, 0.009, 0.003) * (0.038 + 1.34 * guide);
  }
  return vec3(1.0, 0.945, 0.835) * max(0.0, optics - 0.15) * 1.6;
}
float closeDetail(vec3 p, float kind) {
  if (kind > 8.5) {
    // The lamp surface curves around the nose and tail. Project the outer
    // edge along the return so the lenses continue around both corners.
    bool rear = p.z > 0.0;
    float u = abs(p.x) + max(0.0, 1.835 - abs(p.z)) * 0.65;
    float v = p.y - (rear ? 0.816 : 0.634);
    float aa = max(0.001, fwidth(v) + fwidth(u) * 0.45);
    float ribs = textileThread(u * 92.0);
    if (rear) {
      float band = 1.0 - smoothstep(0.022-aa, 0.022+aa, abs(abs(v)-0.062));
      float core = 1.0 - smoothstep(0.008-aa, 0.008+aa, abs(abs(v)-0.062));
      float facets = textileThread(u * 34.0);
      float lens = 0.29 + 0.72 * band + 0.37 * core + 0.07 * ribs + 0.10 * facets * band;
      // Conserve a red marker when the two bands resolve to one pixel.
      return mix(lens, 0.77, smoothstep(0.025, 0.10, aa));
    }
    float r = length(vec2(min(abs(u-0.49), abs(u-0.669)), v));
    float projector = 1.0 - smoothstep(0.047-aa, 0.047+aa, r);
    float ring = 1.0 - smoothstep(0.008-aa, 0.008+aa, abs(r-0.061));
    float strip = 1.0 - smoothstep(0.009-aa, 0.009+aa, abs(v+0.079));
    return 0.14 + 0.39 * projector + 0.91 * ring + 0.76 * strip + 0.052 * ribs;
  }
  if (kind > 6.5) {
    vec2 uv = p.xz + vec2(0.57, -0.83) * p.y;
    float fine = 1.0 - smoothstep(0.02, 0.14, length(fwidth(uv)));
    float clumps = stoneGrain(uv * 2.8);
    float leaves = stoneGrain(uv * 17.0);
    return 1.0 + 0.53 * clumps + fine * (0.86 * leaves + 0.27 * stoneGrain(uv * 53.0));
  }
  if (kind > 5.5) {
    // Longitudinal grain and darkened bearing plates beneath both running rails.
    vec2 uv = vec2(p.x, p.z + p.y * 0.7);
    float aa = max(fwidth(p.x), 0.004);
    float plate = 1.0 - smoothstep(0.12-aa, 0.12+aa, abs(abs(p.x)-0.72));
    float grain = stoneGrain(uv * vec2(4.0, 106.0));
    float fine = 1.0 - smoothstep(0.003,0.038,fwidth(uv.y));
    return (1.0 + 0.42 * stoneGrain(uv * vec2(2.2, 13.0)) + 0.54 * grain * fine)
         * (1.0 - 0.63 * plate) * (0.76 + 0.24 * smoothstep(-0.07,0.04,p.y));
  }
  if (kind > 4.5) {
    vec2 uv = p.xz;
    float pixel = length(fwidth(uv));
    float fade = 1.0 - smoothstep(0.015,0.11,pixel);
    float chips = stoneGrain(uv * 34.0);
    float grit = stoneGrain(uv * 94.0) * (1.0 - smoothstep(0.004,0.022,pixel));
    return 1.0 + 0.32 * stoneGrain(uv * 1.64) + fade * (1.22 * chips + 0.56 * grit);
  }
  if (kind > 3.5) {
    vec2 uv = p.xz + vec2(0.51, 0.91) * p.y;
    float pixel = length(fwidth(uv));
    float fine = 1.0 - smoothstep(0.006, 0.04, pixel);
    float aggregate = stoneGrain(uv * 39.0) * fine;
    float wear = stoneGrain(uv * vec2(3.7, 0.64));
    float lane = abs(abs(p.x) - 2.1);
    float track = 1.0 - smoothstep(0.08, 0.42, abs(lane - 0.77));
    return 1.0 + 0.48 * aggregate + 0.21 * wear - 0.13 * track;
  }
  if (kind < 1.5) {
    float warp = textileThread((p.x + p.z * 0.73) * 210.0);
    float weft = textileThread(p.y * 195.0);
    float twill = textileThread((p.x - p.y + p.z * 0.46) * 78.0);
    return 1.0 + 0.074 * warp * weft + 0.042 * twill;
  }
  if (kind < 2.5) {
    float angle = atan(p.y, p.z);
    float groove = abs(fract(p.x * 28.0 + 0.5) - 0.5);
    float aa = clamp(fwidth(p.x) * 28.0, 0.01, 0.5);
    float channel = (1.0 - smoothstep(0.07-aa, 0.07+aa, groove)) * (1.0 - smoothstep(0.22, 0.5, aa));
    float blocks = textileThread(angle * (56.0 / 6.2831853) + abs(p.x) * 21.0);
    float tread = smoothstep(0.262, 0.282, length(p.yz));
    return 1.0 + tread * (0.09 * blocks - 0.47 * channel);
  }
  float flake = textileThread(dot(p, vec3(227.0, 119.0, -176.0)))
              * textileThread(dot(p, vec3(67.0, 249.0, 137.0)));
  return 1.0 + 0.065 * flake;
}
`;

const patterns = { twill: 1, rubber: 2, paint: 3, stone: 4, ballast: 5, sleeper: 6, garden: 7, lens: 9 } as const;

export function closeDetail(material: MeshStandardMaterial, pattern: keyof typeof patterns) {
  const kind = patterns[pattern];
  material.userData.detailKind = kind;
  material.customProgramCacheKey = () => "closeDetail" + kind;
  material.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec3 vDetailPosition;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n vDetailPosition = position;");
    const detail = `float surfaceLight = closeDetail(vDetailPosition, ${kind}.0);`;
    shader.fragmentShader = "varying vec3 vDetailPosition;\n" + CLOSE_DETAIL_GLSL + shader.fragmentShader.replace(
      "#include <color_fragment>", `#include <color_fragment>\n${detail}\ndiffuseColor.rgb *= surfaceLight;`);
    if (pattern === "lens") {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance = lensEmission(vDetailPosition, surfaceLight);");
    }
  };
  return material;
}
