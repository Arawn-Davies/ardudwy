import { expect, test } from "vitest";
import { spawnPlane } from "./airport";

const wheelOut = () => {};

test("a spawned jump jet's message names the keys with no controller: E, T and G", () => {
  const said = spawnPlane(wheelOut, 0, 0, 0, "vtol")!;
  expect(said).toContain("press E");
  expect(said).toContain("T switches to jet mode, G the gear");
});

test("with a controller connected it names the buttons instead: Y, RB and X, and no keys", () => {
  const said = spawnPlane(wheelOut, 0, 0, 0, "vtol", true)!;
  expect(said).toContain("press Y");
  expect(said).toContain("RB switches to jet mode, X the gear");
  expect(said).not.toMatch(/press E|\bT switches|\bG the gear/);
  expect(spawnPlane(wheelOut, 0, 0, 0, "fighter", true)).toContain("press Y");
});
