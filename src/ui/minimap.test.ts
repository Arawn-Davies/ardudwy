import { expect, test } from "vitest";
import { toMap } from "./minimap";

test("the player is at the middle of the map", () =>
  expect(toMap(100, -50, { x: 100, z: -50 }, 300, 200)).toEqual({ px: 100, py: 100 }));

test("north is up and east is right", () => {
  const north = toMap(100, -80, { x: 100, z: -50 }, 300, 200); // 30 m north
  expect(north.px).toBe(100);
  expect(north.py).toBeCloseTo(100 - (30 / 300) * 200);
  const east = toMap(130, -50, { x: 100, z: -50 }, 300, 200);
  expect(east.px).toBeCloseTo(100 + (30 / 300) * 200);
});
