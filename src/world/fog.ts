/**
 * Fog and haze as the air makes them: light dies away exponentially with distance (Koschmieder: the
 * extinction is 3.912 over the visibility), and the air thins with height, so haze and fog lie in the
 * valleys and over the sea and the hilltops stand clear of them. Shared by the web game (through three.js's
 * fog shader chunks) and the native ports (their own shader), from the shared sky's fog value.
 */

/** Visibility (m) for a fog value from the sky (lightingAt's): clear 30 km, cloudy 16 km, rain 7 km, fog 800 m. */
const VISIBILITY_K = 0.96;
/** Scale height (m) of the haze on a clear day, and of a real fog, lying low. */
const HAZE_HEIGHT = 1000;
const FOG_HEIGHT = 100;
/** The sky's fog values for cloudy and for fog (sky.ts), between which the fog comes down. */
const CLOUDY = 0.00006;
const FOGGY = 0.0012;

export type FogModel = {
  /** Extinction at sea level (per metre). */
  beta: number;
  /** How quickly it thins with height: it's 1/e as thick this many metres up. */
  height: number;
};

/** The fog for the sky's fog value and the night (0 day to 1 night; the dark closes in, as the web game's). */
export function fogModel(fog: number, night = 0): FogModel {
  const visibility = VISIBILITY_K / Math.max(fog * (1 + night * 0.5), 1e-7);
  const foggy = Math.min(1, Math.max(0, (fog - CLOUDY) / (FOGGY - CLOUDY)));
  return { beta: 3.912 / visibility, height: HAZE_HEIGHT + (FOG_HEIGHT - HAZE_HEIGHT) * foggy };
}

/**
 * How much of what's `d` metres off is lost to the fog (0 to 1), seen from `eye` metres above the sea to a
 * point `at` metres up: the fog's thickness integrated along the line between them.
 */
export function fogAmount(m: FogModel, d: number, eye: number, at: number): number {
  const a = Math.max(eye, 0) / m.height;
  const b = Math.max(at, 0) / m.height;
  const mean = Math.abs(b - a) < 1e-3 ? Math.exp(-a) : (Math.exp(-a) - Math.exp(-b)) / (b - a);
  return 1 - Math.exp(-m.beta * d * mean);
}

/**
 * The same, in GLSL (the port's shader and three.js's fog chunk both use it): `fogAmount(beta, height,
 * d, eye, at)`.
 */
export const FOG_GLSL = `
float fogAmount(float beta, float height, float d, float eye, float at) {
  float a = max(eye, 0.0) / height;
  float b = max(at, 0.0) / height;
  float mean = abs(b - a) < 1e-3 ? exp(-a) : (exp(-a) - exp(-b)) / (b - a);
  return 1.0 - exp(-beta * d * mean);
}
`;
