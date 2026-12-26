import { describe, expect, it, test } from "vitest";
import { BUTTONS, DEFAULT_SETTINGS, TAKE_WINDOW, buttonEdges, padX, parseSettings, readPad, uiTriggers } from "./gamepad";

const pad = (axes: number[], pressed: number[] = [], values: Record<number, number> = {}) => ({
  axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: values[i] ?? (pressed.includes(i) ? 1 : 0) })),
});

test("small stick movements inside the deadzone count as nothing; beyond it, smoothly from zero", () => {
  const s = { ...DEFAULT_SETTINGS, deadzone: 0.2 };
  expect(readPad(pad([0.1, -0.15, 0.05, 0]), s).move).toEqual({ x: 0, y: 0 });
  const r = readPad(pad([0.6, 0, 0, 0]), s);
  expect(r.move.x).toBeCloseTo(0.5); // (0.6 - 0.2) / 0.8
  expect(readPad(pad([1, 0, 0, 0]), s).move.x).toBeCloseTo(1);
});

test("pushing the left stick up is forward; the right stick looks, upside down if you like it that way", () => {
  const up = readPad(pad([0, -1, 0, -1]), DEFAULT_SETTINGS);
  expect(up.move.y).toBeCloseTo(1);
  expect(up.look.y).toBeCloseTo(-1);
  expect(readPad(pad([0, 0, 0, -1]), { ...DEFAULT_SETTINGS, invertY: true }).look.y).toBeCloseTo(1);
});

test("the triggers are throttle and brake, by how far they're pulled", () => {
  const r = readPad(pad([0, 0, 0, 0], [], { 6: 0.25, 7: 0.75 }), DEFAULT_SETTINGS);
  expect(r.throttle).toBeCloseTo(0.75);
  expect(r.brake).toBeCloseTo(0.25);
});

test("every button does something, and nothing is mapped twice", () => {
  const names = Object.values(BUTTONS).map((b) => b.does);
  expect(new Set(names).size).toBe(names.length);
  for (const i of [0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 13, 14, 15]) expect(BUTTONS[i], `button ${i}`).toBeDefined();
});

test("a button going down and coming up is told apart from one held", () => {
  expect(buttonEdges(new Set([0]), new Set([0, 3]))).toEqual({ down: [3], up: [] });
  expect(buttonEdges(new Set([0, 3]), new Set([3]))).toEqual({ down: [], up: [0] });
  expect(buttonEdges(new Set([3]), new Set([3]))).toEqual({ down: [], up: [] });
});

test("saved settings are read back, and anything odd falls back to the defaults", () => {
  expect(parseSettings(JSON.stringify({ ...DEFAULT_SETTINGS, controller: true, sensitivity: 1.5 }))).toMatchObject({ controller: true, sensitivity: 1.5 });
  expect(parseSettings("not json")).toEqual(DEFAULT_SETTINGS);
  expect(parseSettings(JSON.stringify({ sensitivity: 99, deadzone: -1, invertY: "yes" }))).toEqual(DEFAULT_SETTINGS);
  expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
  expect(parseSettings(JSON.stringify({ volume: 0, ambience: 0.4, soundAway: true }))).toMatchObject({ volume: 0, ambience: 0.4, soundAway: true });
  expect(parseSettings(JSON.stringify({ volume: 7, ambience: -1, soundAway: 1 }))).toEqual(DEFAULT_SETTINGS);
});

describe("padX", () => {
  it("takes what RB has just chosen, even with a gun in hand", () => {
    expect(padX(1, true, true)).toBe("take");
  });
  it("reloads a gun in hand once the choice has gone stale", () => {
    expect(padX(TAKE_WINDOW + 1, true, true)).toBe("reload");
  });
  it("takes what you're holding with no gun in hand", () => {
    expect(padX(Infinity, false, true)).toBe("take");
  });
  it("reloads with nothing to take", () => {
    expect(padX(0, true, false)).toBe("reload");
    expect(padX(0, false, false)).toBe("none");
  });
});

it("routes pressure to the UI and waits for each trigger to release independently", () => {
  const travel = uiTriggers();
  const state = { throttle: 1, brake: 0.09 };
  expect(travel(state, true, 0.05)).toBeCloseTo(0.05);
  expect(state).toEqual({ throttle: 0, brake: 0 });
  const held = { throttle: 1, brake: 1 };
  expect(travel(held, false, 0.05)).toBe(0);
  expect(held).toEqual({ throttle: 0, brake: 1 });
  expect(travel({ throttle: 0, brake: 0.56 }, true, 0.05)).toBeCloseTo(-0.025);
  const next = { throttle: 1, brake: 0 };
  travel(next, false, 0.05);
  expect(next.throttle).toBe(1);
});

it("persists HUD scale and rejects unsupported values", () => {
  for (const hudScale of [0.5,0.75,1,1.25,1.5]) expect(parseSettings(JSON.stringify({hudScale})).hudScale).toBe(hudScale);
  expect(parseSettings('{"hudScale":0}').hudScale).toBe(1);
});

test("older saves retain full engine and effects levels until adjusted", () => {
  expect(parseSettings("{}")).toMatchObject({ engines: 1, effects: 1 });
  expect(parseSettings('{"engines":0,"effects":0.35}')).toMatchObject({ engines: 0, effects: 0.35 });
});
