import * as THREE from "three";

/**
 * What buildings are faced with: real scans (CC0, public/textures/README.md), held as the layers of one texture
 * array, so a street of brick, stone, render and slate is still one draw. Every vertex of a wall or roof carries
 * its skin's number and its height above the ground (the `skin` attribute; in a native pack, the spare bytes of its
 * colour and normal). Its colour is the wall's own average colour, and the scan varies it: far off, where the scan
 * has faded, or before it has loaded, a wall is already the right colour.
 */
export type SkinSpec = {
  /** public/textures/skins/<set>/ */
  set: string;
  /** Metres across one repeat of the scan, as it was measured. */
  metres: number;
  /** The scan's average colour (linear), which it is divided by. */
  mean: [number, number, number];
  /** How strongly its relief bends the light. */
  relief: number;
  /** Its contrast, 0 to 1: less for a scan of an old and blotchy wall than its own (1). */
  tone?: number;
};

const SKIN_TABLE = {
  plain: { set: "plastered_wall", metres: 2, mean: [0.436, 0.392, 0.335], relief: 0 }, // (never laid: skin 0 is the vertex's colour alone)
  brickRough: { set: "red_bricks_04", metres: 2.5, mean: [0.125, 0.05, 0.019], relief: 1, tone: 0.65 },
  brickOrange: { set: "brick_wall_006", metres: 3, mean: [0.434, 0.193, 0.101], relief: 1 },
  brickOld: { set: "brick_wall_001", metres: 1.05, mean: [0.14, 0.077, 0.051], relief: 1, tone: 0.5 },
  brickBuff: { set: "brick_wall_003", metres: 1.2, mean: [0.315, 0.213, 0.141], relief: 1 },
  brickSmooth: { set: "brick_wall_09", metres: 2.01, mean: [0.358, 0.235, 0.167], relief: 1 },
  brickRed: { set: "red_brick", metres: 1.4, mean: [0.277, 0.138, 0.086], relief: 1 },
  brickPainted: { set: "whitewashed_brick", metres: 2, mean: [0.385, 0.326, 0.269], relief: 1 },
  stoneSquared: { set: "stone_wall_05", metres: 2.06, mean: [0.08, 0.065, 0.046], relief: 1.1 },
  stoneBlocks: { set: "stone_wall_04", metres: 1.7, mean: [0.175, 0.151, 0.131], relief: 1.1 },
  stoneRubble: { set: "castle_wall_slates", metres: 2.5, mean: [0.278, 0.23, 0.153], relief: 1.1 },
  stoneCoursed: { set: "rustic_stone_wall_02", metres: 1.5, mean: [0.252, 0.182, 0.112], relief: 1.1 },
  pebbledash: { set: "gravel_embedded_concrete", metres: 1.6, mean: [0.309, 0.283, 0.239], relief: 1 },
  roughcast: { set: "white_stucco_02", metres: 1.8, mean: [0.425, 0.42, 0.401], relief: 1 },
  render: { set: "plastered_wall", metres: 2, mean: [0.436, 0.392, 0.335], relief: 0.8 },
  renderWorn: { set: "worn_mossy_plasterwall", metres: 3.2, mean: [0.243, 0.222, 0.183], relief: 0.7 },
  concrete: { set: "concrete_wall_008", metres: 2.71, mean: [0.266, 0.237, 0.162], relief: 0.8 },
  metal: { set: "box_profile_metal_sheet", metres: 2, mean: [0.145, 0.019, 0.009], relief: 1 },
  slate: { set: "roof_slates_03", metres: 3, mean: [0.17, 0.163, 0.144], relief: 1 },
  slateFine: { set: "grey_roof_01", metres: 8, mean: [0.109, 0.106, 0.097], relief: 1 },
  tileOld: { set: "roof_07", metres: 2, mean: [0.165, 0.137, 0.09], relief: 1, tone: 0.6 },
  tilePan: { set: "roof_09", metres: 4, mean: [0.255, 0.187, 0.13], relief: 1, tone: 0.8 },
  tilePlain: { set: "clay_roof_tiles_03", metres: 2.6, mean: [0.278, 0.096, 0.041], relief: 1 },
  tileConcrete: { set: "grey_roof_tiles", metres: 3, mean: [0.126, 0.113, 0.079], relief: 1, tone: 0.6 },
  felt: { set: "bitumen", metres: 8, mean: [0.043, 0.038, 0.035], relief: 0.6 },
  asphalt: { set: "asphalt_04", metres: 4.04, mean: [0.24, 0.224, 0.213], relief: 1 },
  kerb: { set: "concrete_wall_008", metres: 1.2, mean: [0.266, 0.237, 0.162], relief: 0.6 },
} as const satisfies Record<string, SkinSpec>;

export type SkinName = keyof typeof SKIN_TABLE;
export const SKINS: Record<SkinName, SkinSpec> = SKIN_TABLE as unknown as Record<SkinName, SkinSpec>;
export const SKIN_NAMES = Object.keys(SKIN_TABLE) as SkinName[];
/** A skin's number: its layer in the texture arrays, and what each vertex carries. */
export const skinIndex = (name: SkinName): number => SKIN_NAMES.indexOf(name);

/** In a native pack a vertex's height above the ground is one spare byte: this many metres a step, from `UP_LOW`. */
export const UP_STEP = 0.15;
export const UP_LOW = -3;
export const packUp = (up: number): number => Math.round(Math.max(0, Math.min(127, (up - UP_LOW) / UP_STEP)));

/** What a native vertex carries in one number (render.cpp's vGlow): 2 and up, its skin and its height; from 1 to 2,
 * window glass, by its window's width; the pack's bytes make the same (pack.cpp). */
export const skinCode = (skin: number, up: number): number => (skin > 0 ? 2 + skin * 128 + packUp(up) + 0.5 : 0);
export const paneByte = (width: number): number => Math.max(1, Math.min(255, Math.round(width * 255)));
/** Those numbers for a geometry with a `skin` or a `pane` attribute, and a pane's colour (where it is in its window). */
export function vertexCodes(g: THREE.BufferGeometry): { code?: Float32Array; colour?: Float32Array } {
  const skin = g.getAttribute("skin"), pane = g.getAttribute("pane");
  if (skin) return { code: Float32Array.from({ length: skin.count }, (_, i) => skinCode(skin.getX(i), skin.getY(i))) };
  if (!pane) return {};
  const colour = new Float32Array(pane.count * 3);
  for (let i = 0; i < pane.count; i++) colour.set([pane.getX(i), pane.getY(i), pane.getZ(i)], i * 3);
  return { code: Float32Array.from({ length: pane.count }, (_, i) => 1 + paneByte(pane.getW(i)) / 256), colour };
}
/** The skins as the native renderer reads them. */
export const skinTable = () => SKIN_NAMES.map((n) => ({ set: SKINS[n].set, metres: SKINS[n].metres, mean: SKINS[n].mean, relief: SKINS[n].relief, tone: SKINS[n].tone ?? 1 }));

/**
 * The shader both games lay skins with (GLSL ES 3). `p` is the surface's place in its own mesh (small numbers, so
 * the scans stay sharp 80 km from the origin), its courses level along the wall whichever way the wall runs.
 */
export const SKIN_GLSL = `
#define SKIN_UP_STEP ${UP_STEP.toFixed(3)}
#define SKIN_UP_LOW ${UP_LOW.toFixed(1)}
uniform mediump sampler2DArray skinColour;  // the scans (sRGB)
uniform mediump sampler2DArray skinSurface; // relief in red and green, roughness in blue, occlusion in alpha
uniform vec4 skinMean[${SKIN_NAMES.length}]; // each skin's average colour, and 1 / metres
uniform vec2 skinDepth[${SKIN_NAMES.length}]; // its relief, its contrast
float skinHash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float skinNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(skinHash(i), skinHash(i + vec2(1, 0)), f.x), mix(skinHash(i + vec2(0, 1)), skinHash(i + vec2(1, 1)), f.x), f.y);
}
void laySkin(vec3 p, vec3 facing, float skin, float up, float dist, inout vec3 base, inout vec3 n, inout float rough) {
  int k = int(skin + 0.5);
  if (k <= 0) return;
  vec3 N = normalize(facing);
  bool flatTop = abs(N.y) > 0.995;
  bool street = up < 0.6 && N.y > 0.55; // (a road or a pavement, its slope changing from step to step: laid from above)
  vec3 T = flatTop || street ? vec3(1.0, 0.0, 0.0) : normalize(vec3(N.z, 0.0, -N.x));
  vec3 B = street ? vec3(0.0, 0.0, 1.0) : cross(N, T);
  vec2 at = vec2(dot(p, T), dot(p, B));
  vec2 uv = vec2(at.x, -at.y) * skinMean[k].w;
  float layer = float(k);
  vec3 scan = texture(skinColour, vec3(uv, layer)).rgb;
  // the same scan again, larger and turned, only for its light and dark: no two stretches of a wall alike
  vec3 broad = texture(skinColour, vec3(vec2(uv.y, uv.x) * 0.23 + 0.37, layer)).rgb;
  vec4 surface = texture(skinSurface, vec3(uv, layer));
  float close = 1.0 - smoothstep(110.0, 420.0, dist);
  vec3 ratio = scan / skinMean[k].rgb;
  float wide = broad.g / skinMean[k].g;
  ratio = pow(max(ratio, vec3(0.01)), vec3(skinDepth[k].y));
  ratio *= mix(1.0, clamp(wide, 0.5, 1.5), 0.22);
  base *= mix(vec3(1.0), clamp(ratio, vec3(0.1), vec3(4.5)), close);
  base *= mix(1.0, 0.45 + 0.55 * surface.a, close);
  bool wall = abs(N.y) < 0.3;
  if (street) {
    // a street: worn paler and patched darker, with stains
    float worn = skinNoise(at * 0.13 + 3.0) * 0.6 + skinNoise(at * 0.7) * 0.4;
    base *= 0.84 + 0.32 * worn;
    base *= 1.0 - 0.22 * smoothstep(0.66, 0.82, skinNoise(at * 0.31 + 60.0));
  } else if (wall) {
    // weather: rain runs down in streaks, and the foot of a wall is splashed and damp
    float streak = skinNoise(vec2(at.x * 1.9, at.y * 0.16)) * 0.6 + skinNoise(vec2(at.x * 5.3 + 9.0, at.y * 0.4)) * 0.4;
    float patchy = skinNoise(at * 0.45 + 17.0);
    base *= mix(1.0, 0.80 + 0.32 * streak, 0.55) * (0.93 + 0.14 * patchy);
    float foot = 1.0 - smoothstep(0.05, 0.55 + 0.8 * patchy, up);
    base *= mix(vec3(1.0), vec3(0.60, 0.61, 0.54), foot * 0.75);
  } else {
    // a roof: lichen and moss in patches, and the odd slate paler or darker
    float moss = smoothstep(0.55, 0.9, skinNoise(at * 0.8 + 5.0) * 0.6 + skinNoise(at * 3.1) * 0.4);
    base = mix(base, base * vec3(0.93, 1.02, 0.72), moss * 0.6);
    base *= 0.90 + 0.20 * skinNoise(at * 0.35 + 40.0);
  }
  vec2 t = (surface.rg * 2.0 - 1.0) * skinDepth[k].x * close;
  n = normalize(N + T * t.x + B * t.y);
  rough = mix(0.92, clamp(surface.b, 0.28, 1.0), close);
}
`;

type Arrays = { colour: { value: THREE.Texture }; surface: { value: THREE.Texture } };
let arrays: Arrays | undefined;

function layered(data: Uint8Array, size: number, srgb: boolean): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(data as Uint8Array<ArrayBuffer>, size, size, SKIN_NAMES.length);
  t.format = THREE.RGBAFormat;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

const toSrgb = (v: number) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));

/** The graphics memory of the skins at `size` pixels a side: two arrays, 4 bytes a pixel, and a third more for the mipmaps. */
export const skinBytes = (size: number): number => Math.round(2 * SKIN_NAMES.length * size * size * 4 * (4 / 3));

/** The scans as two texture arrays: each skin's average to begin with, then the scans, once they've all come. */
function skinArrays(size: number, base = "textures/skins/"): Arrays {
  if (arrays) return arrays;
  const first = new Uint8Array(SKIN_NAMES.length * 4), flat = new Uint8Array(SKIN_NAMES.length * 4);
  SKIN_NAMES.forEach((name, k) => {
    first.set([...SKINS[name].mean.map(toSrgb), 255], k * 4);
    flat.set([128, 128, 220, 255], k * 4);
  });
  const mine: Arrays = { colour: { value: layered(first, 1, true) }, surface: { value: layered(flat, 1, false) } };
  arrays = mine;
  if (typeof document === "undefined") return mine;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  const colour = new Uint8Array(size * size * 4 * SKIN_NAMES.length), surface = new Uint8Array(size * size * 4 * SKIN_NAMES.length);
  const pixels = async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const image = await createImageBitmap(await r.blob(), { resizeWidth: size, resizeHeight: size, resizeQuality: "high", colorSpaceConversion: "none" });
    g.drawImage(image, 0, 0);
    image.close();
    return g.getImageData(0, 0, size, size).data;
  };
  const stride = size * size * 4;
  void Promise.all(
    SKIN_NAMES.map(async (name, k) => {
      const dir = `${base}${SKINS[name].set}/`;
      try {
        colour.set(await pixels(`${dir}color.jpg`), k * stride);
        const relief = Uint8Array.from(await pixels(`${dir}normal.jpg`));
        const mask = await pixels(`${dir}roughness.jpg`); // (occlusion in red, roughness in green)
        const at = k * stride;
        for (let i = 0; i < stride; i += 4) {
          surface[at + i] = relief[i];
          surface[at + i + 1] = relief[i + 1];
          surface[at + i + 2] = mask[i + 1];
          surface[at + i + 3] = mask[i];
        }
      } catch (e) {
        // (a scan that won't load: that skin keeps its plain colour, and the rest their scans)
        console.warn(`skins: ${dir}: ${e instanceof Error ? e.message : String(e)}`);
        for (let i = 0; i < stride; i++) {
          colour[k * stride + i] = first[k * 4 + (i % 4)];
          surface[k * stride + i] = flat[k * 4 + (i % 4)];
        }
      }
    }),
  ).then(() => {
    const old = [mine.colour.value, mine.surface.value];
    mine.colour.value = layered(colour, size, true);
    mine.surface.value = layered(surface, size, false);
    for (const t of old) t.dispose();
  });
  return mine;
}

/** The uniforms' values, the same for both games: each skin's average colour with 1 / metres, and its relief and contrast. */
export const skinMeans = (): THREE.Vector4[] => SKIN_NAMES.map((n) => new THREE.Vector4(...SKINS[n].mean, 1 / SKINS[n].metres));
export const skinDepths = (): THREE.Vector2[] => SKIN_NAMES.map((n) => new THREE.Vector2(SKINS[n].relief, SKINS[n].tone ?? 1));

/** Draw `material` in the skins its vertices name (geometry with a `skin` attribute), the scans `size` pixels a side. */
export function addSkins(material: THREE.MeshStandardMaterial, size: number): void {
  const maps = skinArrays(size);
  const means = skinMeans(), depths = skinDepths();
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    shader.uniforms.skinColour = maps.colour;
    shader.uniforms.skinSurface = maps.surface;
    shader.uniforms.skinMean = { value: means };
    shader.uniforms.skinDepth = { value: depths };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 skin;\nvarying vec2 vSkin;\nvarying vec3 vSkinPos;\nvarying vec3 vSkinNormal;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSkin = skin;\nvSkinPos = position;\nvSkinNormal = normal;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vSkin;\nvarying vec3 vSkinPos;\nvarying vec3 vSkinNormal;\nvec3 skinN;\nfloat skinRough;\n${SKIN_GLSL}`)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        skinN = normalize(vSkinNormal);
        skinRough = roughness;
        laySkin(vSkinPos, vSkinNormal, vSkin.x, vSkin.y, length(vViewPosition), diffuseColor.rgb, skinN, skinRough);`,
      )
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = skinRough;")
      // (the meshes are only ever moved, never turned: their normals are the world's)
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize(mat3(viewMatrix) * skinN);");
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|skins`;
  material.needsUpdate = true;
}
