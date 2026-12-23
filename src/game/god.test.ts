import { expect, test } from "vitest";
import { GOD_DEFAULTS, LIMITS, keepIntact, keepNitrous, parseGod } from "./god";

test("god mode starts off, with everything at its ordinary value", () => {
  expect(GOD_DEFAULTS.on).toBe(false);
  expect(GOD_DEFAULTS.infiniteHealth).toBe(true); // (God Mode on: nothing kills you, unless you turn it off)
  expect(GOD_DEFAULTS.wantedLock).toBe(-1); // not locked
  expect(GOD_DEFAULTS.timeScale).toBe(1);
  expect(GOD_DEFAULTS.walkPace).toBe(1);
  expect(GOD_DEFAULTS.carPower).toBe(1);
  expect(GOD_DEFAULTS.traffic).toBe(1);
  expect(GOD_DEFAULTS.weather).toBe("any");
});

test("saved god settings are read back, and anything out of range is pulled back into it", () => {
  const g = parseGod(JSON.stringify({ on: true, infiniteHealth: true, timeScale: 999, walkPace: 0, carPower: 3, wantedLock: 9, weather: "rain" }));
  expect(g.on).toBe(true);
  expect(g.infiniteHealth).toBe(true);
  expect(g.timeScale).toBe(LIMITS.timeScale[1]);
  expect(g.walkPace).toBe(LIMITS.walkPace[0]);
  expect(g.carPower).toBe(3);
  expect(g.wantedLock).toBe(5);
  expect(g.weather).toBe("rain");
});

test("nonsense gives the defaults", () => {
  expect(parseGod("nope")).toEqual(GOD_DEFAULTS);
  expect(parseGod(null)).toEqual(GOD_DEFAULTS);
  expect(parseGod(JSON.stringify({ weather: "unknown", infiniteHealth: "yes" }))).toEqual(GOD_DEFAULTS);
});

test("time can be frozen or run very fast; you and the car can be very quick", () => {
  expect(LIMITS.timeScale[0]).toBe(0);
  expect(LIMITS.timeScale[1]).toBeGreaterThanOrEqual(30);
  expect(LIMITS.walkPace[1]).toBeGreaterThanOrEqual(5);
  expect(LIMITS.carPower[1]).toBeGreaterThanOrEqual(5);
});

test("infinite nitrous: off by default, kept between visits, and keeps the tank full only while God Mode is on", () => {
  expect(GOD_DEFAULTS.infiniteNitrous).toBe(false);
  expect(parseGod(JSON.stringify({ infiniteNitrous: true })).infiniteNitrous).toBe(true);
  const car = { nitrous: 0.1 };
  keepNitrous({ ...GOD_DEFAULTS, on: false, infiniteNitrous: true }, car);
  expect(car.nitrous).toBe(0.1);
  keepNitrous({ ...GOD_DEFAULTS, on: true, infiniteNitrous: false }, car);
  expect(car.nitrous).toBe(0.1);
  keepNitrous({ ...GOD_DEFAULTS, on: true, infiniteNitrous: true }, car);
  expect(car.nitrous).toBe(1);
  keepNitrous({ ...GOD_DEFAULTS, on: true, infiniteNitrous: true }, undefined); // (on foot: nothing to fill)
});

test("indestructible vehicles: the damage is undone (before anything reads it: no fire), only while God Mode is on", () => {
  const car = { damage: 100 };
  keepIntact({ ...GOD_DEFAULTS, on: false, noCarDamage: true }, car);
  expect(car.damage).toBe(100);
  keepIntact({ ...GOD_DEFAULTS, on: true, noCarDamage: true }, car);
  expect(car.damage).toBe(0);
});

test("God Mode's fly speed: once by default, kept within its limits", () => {
  expect(GOD_DEFAULTS.flySpeed).toBe(1);
  expect(parseGod(JSON.stringify({ flySpeed: 999 })).flySpeed).toBe(LIMITS.flySpeed[1]);
  expect(parseGod(JSON.stringify({ flySpeed: 4 })).flySpeed).toBe(4);
  expect(LIMITS.flySpeed[1]).toBeGreaterThanOrEqual(10);
});
