import { expect, test } from "vitest";
import { parseRailway } from "./railway";
import { trackGeometry } from "./trackMesh";

const r = parseRailway({
  line: [0, 0, 0, -400],
  stations: [{ name: "A", x: -5, z: -200 }, { name: "B", x: -5, z: -380 }],
  loops: [{ points: [0, -100, 3.4, -120, 3.4, -280, 0, -300], ref: "Down Loop" }],
  sidings: [[0, -350, 10, -390]],
});

test("the track is laid along every road: a loop road gets its own rails 3.4 m from the main line's", () => {
  const g = trackGeometry([r, ...r.loops], () => 0);
  const sleepersInLoop = g.sleepers.filter((s) => s.z < -150 && s.z > -250);
  expect(new Set(sleepersInLoop.map((s) => Math.round(s.x))).size).toBe(2); // two lines of sleepers
});

test("as main.ts laid it: sleepers every 0.7 m at +0.2, ballast at +0.12 and rails at +0.32 above the ground", () => {
  const g = trackGeometry([r], () => 10);
  expect(g.sleepers.length).toBe(Math.floor(r.length / 0.7));
  expect(g.sleepers[0].y).toBeCloseTo(10.2, 5);
  expect(g.ballast[1]).toBeCloseTo(10.12, 5);
  expect(g.rails[1]).toBeCloseTo(10.32, 5);
  // two triangles per 3 m step: the ballast strip, and each of two rails
  const steps = Math.floor(r.length / 3);
  expect(g.ballast.length).toBe(steps * 18);
  expect(g.rails.length).toBe(steps * 36);
});

test("the siding gets track too", () => {
  const g = trackGeometry(r.sidings, () => 0);
  expect(g.sleepers.length).toBeGreaterThan(50);
  expect(g.sleepers.every((s) => s.z <= -349)).toBe(true);
});
