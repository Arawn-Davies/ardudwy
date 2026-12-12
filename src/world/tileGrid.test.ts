import { expect, test } from "vitest";
import { tileKey, tileOf, tileOrigin } from "./tileGrid";

test("tileOf handles negatives and edges", () => {
  expect(tileOf(0, 0, 256)).toEqual({ tx: 0, tz: 0 });
  expect(tileOf(-0.5, -0.5, 256)).toEqual({ tx: -1, tz: -1 });
  expect(tileOf(256, 255.999, 256)).toEqual({ tx: 1, tz: 0 });
});
test("tileOrigin", () => expect(tileOrigin(-6, -5, 256)).toEqual({ x: -1536, z: -1280 }));
test("tileKey", () => expect(tileKey(-6, -5)).toBe("-6_-5"));
