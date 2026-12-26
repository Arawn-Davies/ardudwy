import { GRASS_LIGHT_GLSL } from "../render/grassLight";
import { fetchAgain } from "./fetchAgain";
import { windTime } from "./grove";
import * as THREE from "three";

/**
 * Photographed materials (CC0, from ambientCG: see public/textures/README.md)
 * laid on by world position, as surfaces.ts does for the made-up detail:
 * colour, roughness and relief (a normal map, blended across the three
 * axes so walls, roofs and ground all take it without texture coordinates).
 * They fade towards plain with distance, where they would only repeat.
 */

export type PhotoSet = { color: THREE.Texture; normal: THREE.Texture; roughness: THREE.Texture };

const loader = new THREE.ImageLoader();
const sets = new Map<string, PhotoSet>();

type Sized = { image?: unknown };
/** The graphics memory of these sets' maps, estimated: pixels × 4 bytes, and a third more for the mipmaps. */
export function photoBytes(list: Iterable<{ color: Sized; normal: Sized; roughness: Sized }>): number {
  let px = 0;
  for (const set of list)
    for (const t of [set.color, set.normal, set.roughness]) {
      const img = t.image as { width?: number; height?: number } | undefined | null;
      px += (img?.width ?? 0) * (img?.height ?? 0);
    }
  return Math.round(px * 4 * (4 / 3));
}
/** The graphics memory of every photograph loaded so far (the debug overlay's figure). */
export const photoMemory = () => photoBytes(sets.values());

/** Load the maps of a set in public/textures/<name>/. */
export function loadPhotoSet(name: string, base = "textures/", failed?: (url: string) => void, shrink = 1): PhotoSet {
  const key = `${base}${name}/${shrink}`;
  const hit = sets.get(key);
  if (hit) return hit;
  const load = (file: string, colour: boolean) => {
    const url = `${base}${name}/${file}`;
    const t = new THREE.Texture();
    // Materials can bind the texture immediately. Keep this same object
    // through retries so a delayed response also repairs existing meshes.
    void fetchAgain(url).then(r => r.blob()).then(async blob => {
      const source = URL.createObjectURL(blob);
      try {
        const img = await loader.loadAsync(source);
        if (shrink > 1) {
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(img.width / shrink));
          canvas.height = Math.max(1, Math.round(img.height / shrink));
          canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
          t.image = canvas;
        } else t.image = img;
        t.needsUpdate = true;
      } finally {
        URL.revokeObjectURL(source);
      }
    }).catch(() => failed?.(url));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return t;
  };
  const set = { color: load("color.jpg", true), normal: load("normal.jpg", false), roughness: load("roughness.jpg", false) };
  sets.set(key, set);
  return set;
}

export type PhotoOptions = {
  /** ERYRI: steep ground drawn in this rock, projected three ways (triplanar), not stretched down a slope. */
  cliff?: PhotoSet;
  /** ERYRI: the roughness map packs ambient occlusion in red and roughness in green (Poly Haven's scans). */
  packed?: boolean;
  /** ERYRI: broad changes of hue and exposure over the surface, and the photo's tone kept in range. */
  weathering?: boolean;
  /** Metres across one repeat. */
  metres: number;
  /** Seen from above only (ground, roads: cheaper) or from all sides (walls, roofs). */
  from?: "above" | "all sides";
  /** Take the photo's colour, or only its brightness (keeping the surface's own colour). */
  colour?: "photo" | "brightness";
  /** 0 keeps the photo's colour; 1 washes it to grey, so the surface's own colour shows through. */
  wash?: number;
  /** How strongly the relief bends the light. */
  relief?: number;
  /** Brightness multiplier for the photo's colour (2 keeps a mid-grey photo at the surface's own brightness). */
  gain?: number;
};

let ids = 0;

export function addPhoto(material: THREE.MeshStandardMaterial, set: PhotoSet, opts: PhotoOptions): void {
  const from = opts.from ?? "all sides";
  const colour = opts.colour ?? "photo";
  const id = ids++;
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    if (opts.cliff) {
      shader.uniforms.cliffColor = { value: opts.cliff.color };
      shader.uniforms.cliffNormal = { value: opts.cliff.normal };
      shader.uniforms.cliffMask = { value: opts.cliff.roughness };
    }
    if (colour === "brightness") shader.uniforms.grassTime = windTime;
    shader.uniforms.photoColor = { value: set.color };
    shader.uniforms.photoNormal = { value: set.normal };
    shader.uniforms.photoRough = { value: set.roughness };
    shader.uniforms.photoScale = { value: 1 / opts.metres };
    shader.uniforms.photoWash = { value: opts.wash ?? 0 };
    shader.uniforms.photoRelief = { value: opts.relief ?? 1 };
    shader.uniforms.photoGain = { value: opts.gain ?? 2 };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPhotoPos;\nvarying vec3 vPhotoNormal;")
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
        vec4 photoWorld = modelMatrix * vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          photoWorld = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #endif
        vPhotoPos = photoWorld.xyz;
        vPhotoNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    // sample a map from above, or blended across the three axes by which way the surface faces
    const sample = (map: string) =>
      from === "above"
        ? `texture2D(${map}, photoP.xz)`
        : `(texture2D(${map}, photoP.zy) * photoW.x + texture2D(${map}, photoP.xz) * photoW.y + texture2D(${map}, photoP.xy) * photoW.z)`;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        ${colour === "brightness" ? "uniform float grassTime;\n" + GRASS_LIGHT_GLSL : ""}
        uniform sampler2D photoColor;
        uniform sampler2D photoNormal;
        uniform sampler2D photoRough;
        uniform float photoScale;
        uniform float photoWash;
        uniform float photoRelief;
        uniform float photoGain;
        varying vec3 vPhotoPos;
        varying vec3 vPhotoNormal;
        vec3 photoP;
        vec3 photoW;
        float photoNear;
        ${opts.cliff ? `
        uniform sampler2D cliffColor, cliffNormal, cliffMask;
        float rock;
        vec3 cliffP;
        vec2 rockW;
        vec2 cliffSurface;` : ""}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        photoP = vPhotoPos * photoScale;
        photoW = pow(abs(normalize(vPhotoNormal)), vec3(4.0));
        photoW /= (photoW.x + photoW.y + photoW.z + 1e-5);
        photoNear = 1.0 - smoothstep(60.0, 260.0, length(vViewPosition));
        {
          vec3 photo = ${sample("photoColor")}.rgb;
          ${colour === "brightness" ? "photo = mix(photo, texture2D(photoColor, mat2(1.28, 1.71, -1.71, 1.28) * photoP.xz).rgb, 0.28 * photoNear);" : ""}
          float photoBrightness = dot(photo, vec3(0.299, 0.587, 0.114));
          ${
            colour === "brightness"
              ? "vec3 tone = vec3(photoBrightness * photoGain * 1.1) * grassLight(diffuseColor.rgb, photo, photoBrightness, vPhotoPos.xz, grassTime, normalize(vPhotoNormal).y);"
              : "vec3 tone = mix(photo, vec3(photoBrightness), photoWash) * photoGain;"
          }
          ${opts.weathering || opts.cliff ? `
          // Broad changes of hue and exposure break up repeated courses of masonry.
          float weathering = sin(dot(vPhotoPos, vec3(0.34,0.51,0.21)) + sin(vPhotoPos.y * 1.9)) *
                             cos(dot(vPhotoPos, vec3(-0.16,0.17,0.43)));
          tone = clamp(tone, vec3(0.18), vec3(2.8));
          diffuseColor.rgb *= mix(vec3(1.0), tone, photoNear) * (1.0 + 0.14 * weathering);` : `
          diffuseColor.rgb *= mix(vec3(1.0), tone, photoNear);`}
          ${opts.cliff ? `
          cliffP = vPhotoPos / 4.6;
          rockW = photoW.xz / max(0.00001, photoW.x + photoW.z);
          rock = 1.0 - smoothstep(0.51, 0.91, abs(normalize(vPhotoNormal).y) + 0.055 * weathering);
          vec3 exposed = texture2D(cliffColor, cliffP.zy).rgb * rockW.x + texture2D(cliffColor, cliffP.xy).rgb * rockW.y;
          cliffSurface = texture2D(cliffMask, cliffP.zy).rg * rockW.x + texture2D(cliffMask, cliffP.xy).rg * rockW.y;
          rock = smoothstep(0.0, 1.0, rock + rock * (1.0 - rock) * (0.5 - cliffSurface.r) * photoNear * 1.5);
          exposed = mix(vec3(0.17,0.162,0.15), exposed * mix(0.55,1.0,cliffSurface.r), photoNear);
          diffuseColor.rgb = mix(diffuseColor.rgb, exposed, rock);` : ""}
        }`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        vec2 photoMask = ${sample("photoRough")}.rg;
        ${opts.cliff ? "photoMask = mix(photoMask, cliffSurface, rock);" : ""}
        ${opts.packed ? "diffuseColor.rgb *= mix(1.0, 0.52 + 0.48 * photoMask.r, photoNear);" : ""}
        roughnessFactor *= ${opts.packed ? "mix(1.0, clamp(photoMask.g * 1.13,0.36,1.0), photoNear)" : "mix(1.0, photoMask.g * 1.4, photoNear)"};`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        {
          // the photo's relief, in world space, then back to the view for the lighting
          vec3 N = normalize(vPhotoNormal);
          float k = photoRelief * photoNear;
          ${
            from === "above"
              ? `vec3 t = ${sample("photoNormal").replace(".rgb", "")}.xyz * 2.0 - 1.0;
          vec3 world = normalize(vec3(N.x + t.x * k, N.y, N.z + t.y * k));`
              : `vec3 tx = texture2D(photoNormal, photoP.zy).xyz * 2.0 - 1.0;
          vec3 ty = texture2D(photoNormal, photoP.xz).xyz * 2.0 - 1.0;
          vec3 tz = texture2D(photoNormal, photoP.xy).xyz * 2.0 - 1.0;
          vec3 nx = vec3(N.x, N.y + tx.y * k, N.z + tx.x * k);
          vec3 ny = vec3(N.x + ty.x * k, N.y, N.z + ty.y * k);
          vec3 nz = vec3(N.x + tz.x * k, N.y + tz.y * k, N.z);
          vec3 world = normalize(nx * photoW.x + ny * photoW.y + nz * photoW.z);`
          }
          ${opts.cliff ? `
          vec2 ax = texture2D(cliffNormal, cliffP.zy).rg * 2.0 - 1.0;
          vec2 az = texture2D(cliffNormal, cliffP.xy).rg * 2.0 - 1.0;
          vec3 relief = vec3(0.0, ax.y, ax.x) * rockW.x + vec3(az, 0.0) * rockW.y;
          world = normalize(mix(world, N + relief * photoNear, rock));` : ""}
          normal = normalize(mat3(viewMatrix) * world);
        }`,
      );
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|photo:${id}:${from}:${colour}`;
  material.needsUpdate = true;
}
