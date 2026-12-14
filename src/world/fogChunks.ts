import * as THREE from "three";
import { SEA_LEVEL } from "../shared/look";
import { FOG_GLSL, type FogModel } from "./fog";

/**
 * The web game's fog as world/fog.ts has it (thinning with height, exponential with distance), in place of
 * three.js's own: its fog chunks replaced, once, before anything's drawn. The scene's fog is a THREE.Fog
 * carrying the model: `near` the extinction at sea level, `far` the scale height (set by setFog).
 */
export function installFog(): void {
  THREE.ShaderChunk.fog_pars_vertex = `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorld;
#endif
`;
  THREE.ShaderChunk.fog_vertex = `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz;
#endif
`;
  THREE.ShaderChunk.fog_pars_fragment = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorld;
  uniform float fogNear; // the extinction at sea level (per metre)
  uniform float fogFar;  // the scale height (m)
  ${FOG_GLSL}
#endif
`;
  THREE.ShaderChunk.fog_fragment = `
#ifdef USE_FOG
  float fogFactor = fogAmount(fogNear, fogFar, length(vFogWorld - cameraPosition), cameraPosition.y - ${SEA_LEVEL.toFixed(2)}, vFogWorld.y - ${SEA_LEVEL.toFixed(2)});
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif
`;
}

/** Set the scene's fog to `m`, in `colour`. */
export function setFog(fog: THREE.Fog, m: FogModel, colour: THREE.Color): void {
  fog.color.copy(colour);
  fog.near = m.beta;
  fog.far = m.height;
}
