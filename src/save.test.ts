import { expect, test } from "vitest";
import { type SaveState, parseSave, serialiseSave } from "./save";

const state: SaveState = {
  version: 1,
  mode: "drive",
  camera: { x: 1, y: 2, z: 3 },
  yaw: 0.5,
  pitch: -0.1,
  walker: { x: 4, y: 5, z: 6 },
  car: { x: 7, z: 8, heading: 1.2, speed: 3 },
  health: 80,
  wanted: 2,
  weapon: 2,
};

test("a saved game reads back the same", () => expect(parseSave(serialiseSave(state))).toEqual(state));

test("a save with no car is fine", () => {
  const noCar = { ...state, car: undefined, mode: "walk" as const };
  expect(parseSave(serialiseSave(noCar))).toEqual(noCar);
});

test("anything unreadable is ignored rather than breaking the game", () => {
  expect(parseSave(null)).toBeUndefined();
  expect(parseSave("not json")).toBeUndefined();
  expect(parseSave(JSON.stringify({ ...state, version: 99 }))).toBeUndefined();
  expect(parseSave(JSON.stringify({ ...state, camera: { x: "a" } }))).toBeUndefined();
  expect(parseSave(JSON.stringify({ ...state, mode: "swim" }))).toBeUndefined();
});

test("health and wanted level are kept in range", () => {
  const odd = parseSave(JSON.stringify({ ...state, health: 500, wanted: 9 }))!;
  expect(odd.health).toBe(100);
  expect(odd.wanted).toBe(5);
});

test("what you carry is saved too, and an old save without it still loads", () => {
  const carrying = { ...state, stash: { cocaine: 2, lsd: 1 } };
  expect(parseSave(serialiseSave(carrying))!.stash).toEqual({ cocaine: 2, lsd: 1 });
  expect(parseSave(serialiseSave(state))!.stash).toBeUndefined();
  expect(parseSave(JSON.stringify({ ...state, stash: { cocaine: "x", lsd: 1, bogus: 3 } }))!.stash).toEqual({ lsd: 1 });
});

test("cash is saved, never negative", () => {
  expect(parseSave(serialiseSave({ ...state, cash: 42 }))!.cash).toBe(42);
  expect(parseSave(JSON.stringify({ ...state, cash: -5 }))!.cash).toBe(0);
  expect(parseSave(serialiseSave(state))!.cash).toBeUndefined();
});
