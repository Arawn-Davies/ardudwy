/** Shared by the web and desktop terrain shaders. Keep rock, sand and
 * paving neutral. Use the existing mip-filtered scan for blade detail. */
export const GRASS_LIGHT_GLSL = `
vec3 grassLight(vec3 albedo, vec3 scan, float luminance, vec2 worldXZ, float seconds, float up) {
  float green = smoothstep(0.005, 0.065, albedo.g - max(albedo.r, albedo.b));
  float turf = green * smoothstep(0.62, 0.90, up);
  vec2 phase = vec2(dot(worldXZ, vec2(0.46, 0.32)), dot(worldXZ, vec2(-0.19, 0.37)));
  // Cross the two swath directions to break up evenly spaced scan repeats.
  float patchiness = sin(phase.x * 0.31 + sin(phase.y * 0.47)) * cos(phase.y * 0.23 + sin(phase.x));
  float dry = smoothstep(0.12, 0.95, patchiness);
  float drift = sin(phase.y + seconds * 0.53);
  float gust = max(0.0, sin(phase.x + seconds * 1.8 + drift));
  vec3 grain = clamp(scan / max(luminance, 0.025), vec3(0.45), vec3(1.65));
  vec3 tips = vec3(0.98, 1.08, 0.92) + vec3(0.26, 0.18, 0.06) * gust * gust;
  return mix(vec3(1.0), tips * mix(vec3(0.88,0.94,0.92), vec3(1.22,1.03,0.81), dry) * mix(vec3(1.0), grain, 0.44), turf);
}
`;
