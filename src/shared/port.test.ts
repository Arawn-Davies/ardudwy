import { expect, test } from "vitest";
import { createPlayer, goneDown, look } from "./port";

const places = { places: [{ name: "Harlech", kind: "town", x: 0, z: 0 }], areas: [] };
const flat = () => 10;
const still = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, run: false, jump: false };

test("the player stands on the ground they're given and walks forward with the stick", () => {
  const p = createPlayer(0, 0, flat, places);
  const a = p.step(still, 1 / 60);
  expect(a.y).toBe(10);
  let v = a;
  for (let k = 0; k < 60; k++) v = p.step({ ...still, moveY: -1 }, 1 / 60); // stick up: forward (north, -z)
  expect(v.z).toBeLessThan(-2);
  expect(v.camera.z).toBeGreaterThan(v.z); // the camera behind
});

test("the place name and the language are the web game's own", () => {
  expect(createPlayer(0, 0, flat, places).step(still, 0.016).place).toBe("Harlech · Lower Town");
  expect(createPlayer(0, 0, () => 60, places, "cy").step(still, 0.016).place).toBe("Harlech · Y Dref Uchaf");
  expect(goneDown(0, "cy")).toBe("WEDI MEDDWI");
});

test("the look comes from the shared module", () => {
  expect(look.SEA_LEVEL).toBe(0.4);
  expect(look.COVER_COLOURS.grass).toBe(0x5d7b42);
});

import { createSky } from "./port";

test("the sky: the web game's clock, weather and light", () => {
  const sky = createSky(12 * 60, 20000);
  const noon = sky.tick(0.016);
  expect(noon.time).toBe("12:00");
  expect(noon.night).toBe(0);
  sky.setTime(0);
  expect(sky.tick(0.016).night).toBeGreaterThan(0.5);
});
