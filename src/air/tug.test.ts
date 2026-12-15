import { describe, expect, test } from "vitest";
import { TOW_REACH, TOW_SPEED, buildTugMesh, startTow, stepTow, tugAt } from "./tug";

const runway = { x: 0, z: 0, heading: 0 }; // (the runway's end, facing north along it)

describe("the tug: towing a stopped aircraft out to the end of the runway (tug.ts)", () => {
  test("it brings the aircraft to the runway's end, lined up along it", () => {
    const tow = startTow({ x: 120, z: 40, heading: 2, speed: 0, grounded: true }, runway)!;
    expect(tow).toBeDefined();
    let at = stepTow(tow, 0);
    for (let k = 0; k < 60 * 300 && !at.done; k++) at = stepTow(tow, 1 / 60);
    expect(at.done).toBe(true);
    expect(Math.hypot(at.x - runway.x, at.z - runway.z)).toBeLessThan(1e-6);
    expect(Math.cos(at.heading - runway.heading)).toBeCloseTo(1, 6);
  });

  test("at a tug's pace: turning on the spot, then straight there, no faster than TOW_SPEED", () => {
    const tow = startTow({ x: 0, z: 200, heading: 0, speed: 0, grounded: true }, runway)!;
    let last = stepTow(tow, 0), steps = 0;
    for (; !last.done; steps++) {
      const next = stepTow(tow, 1 / 60);
      expect(Math.hypot(next.x - last.x, next.z - last.z) * 60).toBeLessThanOrEqual(TOW_SPEED + 1e-6);
      last = next;
    }
    expect(steps / 60).toBeGreaterThanOrEqual(200 / TOW_SPEED - 0.1);
  });

  test("not while moving, in the air, already lined up there, or far from the airfield", () => {
    expect(startTow({ x: 50, z: 0, heading: 0, speed: 5, grounded: true }, runway)).toBeUndefined();
    expect(startTow({ x: 50, z: 0, heading: 0, speed: 0, grounded: false }, runway)).toBeUndefined();
    expect(startTow({ x: 1, z: 1, heading: 0, speed: 0, grounded: true }, runway)).toBeUndefined();
    expect(startTow({ x: TOW_REACH + 10, z: 0, heading: 0, speed: 0, grounded: true }, runway)).toBeUndefined();
  });

  test("the tug stands ahead of the nose, facing the aircraft, its towbar to the nose wheel", () => {
    const at = tugAt({ x: 10, z: 10, heading: 0 }, 33);
    expect(at.z).toBeLessThan(10 - 33 / 2); // (north of the nose: the aircraft faces north)
    expect(Math.abs(at.x - 10)).toBeLessThan(1e-6);
    expect(Math.cos(at.heading - Math.PI)).toBeCloseTo(1, 6);
  });

  test("a tug to draw: a low body, a cab, wheels", () => {
    const mesh = buildTugMesh();
    let meshes = 0;
    mesh.traverse((o) => (o as { isMesh?: boolean }).isMesh && meshes++);
    expect(meshes).toBeGreaterThanOrEqual(3);
    expect(mesh.name).toBe("tug");
  });
});

test("calling the tug says what it's doing, or why not", async () => {
  const { callTug } = await import("./tug");
  expect(callTug({ x: 300, z: 0, heading: 0, speed: 0, grounded: true }, runway).tow).toBeDefined();
  expect(callTug({ x: 300, z: 0, heading: 0, speed: 0, grounded: true }, runway).say).toMatch(/tug/);
  expect(callTug({ x: 300, z: 0, heading: 0, speed: 20, grounded: true }, runway)).toEqual({ say: "Stop on the ground first, then call the tug." });
  expect(callTug({ x: 300, z: 0, heading: 0, speed: 0, grounded: false }, runway)).toEqual({ say: "Stop on the ground first, then call the tug." });
  expect(callTug({ x: TOW_REACH * 2, z: 0, heading: 0, speed: 0, grounded: true }, runway)).toEqual({ say: "There's no tug out here: it's the airfield's." });
  expect(callTug({ x: 1, z: 0, heading: 0, speed: 0, grounded: true }, runway)).toEqual({ say: "You're at the end of the runway already." });
});
