import { expect, test } from "vitest";
import { spawnPlane } from "./airport";

test("a spawned aircraft's message is what it is and how far off", () => {
  const at: { x: number; z: number }[] = [];
  expect(spawnPlane((s) => at.push(s), 0, 0, 0, "vtol")).toMatch(/^Jump jet · \d+ m ahead$/);
  expect(spawnPlane((s) => at.push(s), 0, 0, 0, "plane")).toMatch(/^Light aircraft · \d+ m ahead$/);
  expect(spawnPlane((s) => at.push(s), 0, 0, 0, "hovercraft")).toBeUndefined();
  expect(at.length).toBe(2);
});
