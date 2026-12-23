/**
 * ERYRI's atmosphere (from f60f31f; docs/eryri.md): the numbers main.ts applies on ERYRI only. Classic keeps its
 * own: the sky's clouds at three.js's defaults, soft shadows, half the ambient as sky fill.
 */

/** The sky's clouds (three.js Sky's cloudCoverage and cloudDensity) for the weather's cover, 0 clear to 1 overcast. */
export function cloudsFor(cover: number): { coverage: number; density: number } {
  return { coverage: 0.34 + cover * 0.79, density: 0.46 + cover };
}

/** Paved roads in the rain (0 dry to 1 pouring): their roughness, and their colour times `shade`. */
export function wetRoad(rain: number): { roughness: number; shade: number } {
  return { roughness: 1 - 0.78 * rain, shade: 1 - 0.32 * rain };
}

/** The hemisphere fill as a share of the ambient light: less where the sky lights the world itself (Sky lighting). */
export function skyLightScale(skyLight: boolean): number {
  return skyLight ? 0.85 : 1.35;
}

/** ERYRI's sun shadows: filtered (PCF, radius), sitting closer to what casts them. */
export const ERYRI_SHADOW = { normalBias: 0.09, radius: 2.2 } as const;
