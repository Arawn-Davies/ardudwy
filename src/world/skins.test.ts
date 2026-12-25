import { expect, test } from "vitest";
import { STYLES } from "./houseStyle";
import { SKINS, SKIN_GLSL, SKIN_NAMES, UP_LOW, UP_STEP, packUp } from "./skins";

// (their names only: none is loaded)
const scans = Object.keys(import.meta.glob("/public/textures/skins/*/*.jpg", { query: "?url" }));

test("every skin's scan is there: its colour, relief, and roughness", () => {
  for (const name of SKIN_NAMES) for (const map of ["color", "normal", "roughness"]) expect(scans, `${name}: ${map}`).toContain(`/public/textures/skins/${SKINS[name].set}/${map}.jpg`);
});

test("a native pack has room for them: a skin's number and a height in a byte each", () => {
  expect(SKIN_NAMES.length).toBeLessThan(128);
  expect(packUp(-100)).toBe(0);
  expect(packUp(1000)).toBe(127);
  expect(packUp(3) * UP_STEP + UP_LOW).toBeCloseTo(3, 0);
});

test("the shader's tables are as long as the list of skins, and every style's skins are in it", () => {
  expect(SKIN_GLSL).toContain(`skinMean[${SKIN_NAMES.length}]`);
  for (const [name, s] of Object.entries(STYLES)) for (const k of [s.wall, s.roof, ...(s.upper ? [s.upper.wall] : [])]) expect(SKIN_NAMES, name).toContain(k);
});
