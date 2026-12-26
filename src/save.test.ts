import { expect, test } from "vitest";
import { type SaveState, parseSave, savedIn, serialiseSave } from "./save";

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

test("the time of day and the weather are saved", () => {
  const t = parseSave(serialiseSave({ ...state, minutes: 1234.5, weather: "rain" }))!;
  expect(t.minutes).toBeCloseTo(1234.5);
  expect(t.weather).toBe("rain");
  expect(parseSave(JSON.stringify({ ...state, weather: "snow" }))!.weather).toBe("snow");
  expect(parseSave(JSON.stringify({ ...state, minutes: 99999, weather: "invalid" }))!.weather).toBeUndefined();
  expect(parseSave(JSON.stringify({ ...state, minutes: 99999 }))!.minutes).toBeLessThan(1440);
});

test("the weapons you own are saved, ignoring anything that isn't a list of names", () => {
  expect(parseSave(serialiseSave({ ...state, owned: ["fists", "pistol", "leek"] }))!.owned).toEqual(["fists", "pistol", "leek"]);
  expect(parseSave(JSON.stringify({ ...state, owned: [1, 2] }))!.owned).toBeUndefined();
});

test("the date is saved as a whole day number", () => {
  expect(parseSave(serialiseSave({ ...state, day: 20434 }))!.day).toBe(20434);
  expect(parseSave(JSON.stringify({ ...state, day: 1.5 }))!.day).toBeUndefined();
});

test("the rounds in each gun are saved; anything malformed is dropped", () => {
  const ammo = { pistol: { mag: 7, spare: 24 }, shotgun: { mag: 2, spare: 0 } };
  expect(parseSave(serialiseSave({ ...state, ammo }))!.ammo).toEqual(ammo);
  expect(parseSave(JSON.stringify({ ...state, ammo: { pistol: { mag: -1, spare: 2 }, rifle: "lots" } }))!.ammo).toEqual({});
});

test("cash is kept to the penny", () => {
  const back = parseSave(serialiseSave({ ...state, cash: 96.5 }));
  expect(back?.cash).toBe(96.5);
});

test("impossible values in a save are brought back within reason", () => {
  const s = parseSave(serialiseSave({ ...state, pitch: 10, car: { x: 0, z: 0, heading: 0, speed: 1e6 } }))!;
  expect(s.pitch).toBeLessThan(Math.PI / 2);
  expect(s.car!.speed).toBeLessThanOrEqual(80);
});

test("a game saved while you were down says so (you come round at a health centre); otherwise nothing", () => {
  expect(parseSave(serialiseSave({ ...state, down: true }))?.down).toBe(true);
  expect(parseSave(serialiseSave(state))?.down).toBeUndefined();
  expect(parseSave(JSON.stringify({ ...state, down: "yes" }))?.down).toBeUndefined();
});

test("saved in a boat: the boat and where it is come back; a damaged one is dropped, not the save", () => {
  const inBoat = { ...state, boat: { mooring: 2, x: -1120, z: -7100, heading: 1.2 } };
  expect(parseSave(serialiseSave(inBoat))).toEqual(inBoat);
  const bad = parseSave(JSON.stringify({ ...state, boat: { mooring: "x", x: 1 } }));
  expect(bad).toBeDefined();
  expect(bad?.boat).toBeUndefined();
});

test("each region keeps its own save; the default region's is where saves always were", async () => {
  const { saveKey } = await import("./save");
  expect(saveKey("gogledd-cymru")).toBe("ardudwy.save");
  expect(saveKey("test-dolgellau")).toBe("ardudwy.save.test-dolgellau");
});

test("a save read in the other region: all of you, none of where you were, and each region's car its own", () => {
  const p = { x: 1, y: 2, z: 3 };
  const cy = "gogledd-cymru", le = "leicestershire";
  const s: SaveState = { version: 1, region: cy, mode: "drive", camera: p, walker: p, yaw: 0, pitch: 0, health: 50, wanted: 1, weapon: 2, cash: 9, car: { x: 5, z: 6, heading: 0, speed: 20 }, boat: { mooring: 1, x: 0, z: 0, heading: 0 }, elsewhere: { [le]: { x: 70, z: 80, heading: 1, speed: 0 } } };
  expect(savedIn(s, cy)).toEqual({ here: true, state: s });
  const there = savedIn(s, le);
  expect(there.here).toBe(false);
  expect(there.state).toMatchObject({ region: le, mode: "walk", health: 50, cash: 9, car: { x: 70, z: 80 }, elsewhere: { [cy]: { x: 5, z: 6, speed: 0 } } });
  expect(there.state.boat).toBeUndefined();
  expect(there.state.elsewhere![le]).toBeUndefined();
  expect(savedIn(there.state, cy).state.car).toMatchObject({ x: 5, z: 6 });
  expect(parseSave(serialiseSave(s))).toEqual(s);
  expect(parseSave(JSON.stringify({ ...s, region: "atlantis", elsewhere: { atlantis: s.car, [le]: { x: "?" } } }))).toMatchObject({ cash: 9 });
  expect(parseSave(JSON.stringify({ ...s, region: "atlantis" }))!.region).toBeUndefined();
});

test("fuel survives saving and corrupt levels are bounded",()=>{
  const s={...state,car:{x:0,z:0,heading:0,speed:0,fuel:.35},boat:{mooring:0,x:1,z:2,heading:0,fuel:5}};
  const restored=parseSave(serialiseSave(s))!;
  expect(restored.car?.fuel).toBe(.35);
  expect(restored.boat?.fuel).toBe(1);
});

test("jetpack tanks survive saves even when unequipped", () => {
  expect(parseSave(serialiseSave({...state,jetFuel:0,jetNitrous:0.2}))).toMatchObject({jetFuel:0,jetNitrous:0.2});
});
