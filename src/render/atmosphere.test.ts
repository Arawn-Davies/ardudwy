import { expect, test } from "vitest";
import { ERYRI_SHADOW, cloudsFor, skyLightScale, wetRoad } from "./atmosphere";

test("ERYRI's clouds follow the weather: thin and light when clear, thick and full when overcast", () => {
  const clear = cloudsFor(0), overcast = cloudsFor(1);
  expect(clear.coverage).toBeCloseTo(0.34);
  expect(overcast.coverage).toBeGreaterThan(clear.coverage);
  expect(overcast.density).toBeGreaterThan(clear.density);
});

test("roads darken and shine in the rain, and are as they were when it's dry", () => {
  expect(wetRoad(0)).toEqual({ roughness: 1, shade: 1 });
  const wet = wetRoad(1);
  expect(wet.roughness).toBeCloseTo(0.22);
  expect(wet.shade).toBeCloseTo(0.68);
});

test("ERYRI's sky light: less fill where the sky lights the world itself, more where it doesn't; sharper shadows", () => {
  expect(skyLightScale(true)).toBeLessThan(skyLightScale(false));
  expect(ERYRI_SHADOW.normalBias).toBeLessThan(0.6); // (Classic's: ERYRI's shadows sit closer to what casts them)
});
