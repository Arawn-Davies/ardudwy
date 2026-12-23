import { expect, test } from "vitest";
import { clockText, lightingAt, newWeather, placeStreetLights, stepClock, stepWeather, sunAt } from "./sky";

test("two real seconds are one minute of game time, and the day wraps at midnight", () => {
  const c = { minutes: 8 * 60 };
  stepClock(c, 2);
  expect(c.minutes).toBeCloseTo(8 * 60 + 1);
  c.minutes = 23 * 60 + 59;
  stepClock(c, 4);
  expect(c.minutes).toBeCloseTo(1);
});

test("the clock reads as a 24-hour time", () => {
  expect(clockText(0)).toBe("00:00");
  expect(clockText(9 * 60 + 5.9)).toBe("09:05");
  expect(clockText(23 * 60 + 59)).toBe("23:59");
});

test("the sun is high at noon, below the horizon at midnight, and rises around six", () => {
  expect(sunAt(12 * 60).elevation).toBeGreaterThan(0.6);
  expect(sunAt(0).elevation).toBeLessThan(0);
  expect(sunAt(6 * 60 - 20).elevation).toBeLessThan(0);
  expect(sunAt(6 * 60 + 20).elevation).toBeGreaterThan(0);
  expect(sunAt(18 * 60 + 20).elevation).toBeLessThan(0);
});

test("it rises in the east, stands in the south at noon and sets in the west", () => {
  const east = sunAt(7 * 60);
  const south = sunAt(12 * 60);
  const west = sunAt(17 * 60);
  expect(east.x).toBeGreaterThan(0.3); // +x is east
  expect(south.z).toBeGreaterThan(0.3); // +z is south
  expect(west.x).toBeLessThan(-0.3);
});

const clear = { kind: "clear" as const, next: "clear" as const, blend: 1, left: 100 };
const rain = { kind: "rain" as const, next: "rain" as const, blend: 1, left: 100 };
const fog = { kind: "fog" as const, next: "fog" as const, blend: 1, left: 100 };

test("lamps are off on a clear day and on at night", () => {
  expect(lightingAt(12 * 60, clear).lampsOn).toBe(false);
  expect(lightingAt(23 * 60, clear).lampsOn).toBe(true);
  expect(lightingAt(23 * 60, clear).night).toBeGreaterThan(0.8);
});

test("lamps come on in the day when the weather turns foul", () => {
  expect(lightingAt(12 * 60, rain).lampsOn).toBe(true);
  expect(lightingAt(12 * 60, fog).lampsOn).toBe(true);
});

test("rain and fog dim the sun and thicken the fog", () => {
  const sunny = lightingAt(12 * 60, clear);
  const wet = lightingAt(12 * 60, rain);
  const misty = lightingAt(12 * 60, fog);
  expect(wet.sun).toBeLessThan(sunny.sun * 0.6);
  expect(misty.fog).toBeGreaterThan(sunny.fog * 5);
  expect(wet.rain).toBeGreaterThan(0.5);
  expect(sunny.rain).toBe(0);
});

test("weather changes now and then, to real states, blending over time", () => {
  let state = 12345;
  const rand = () => (state = (state * 9301 + 49297) % 233280) / 233280;
  const w = newWeather();
  const seen = new Set<string>();
  for (let k = 0; k < 20000; k++) {
    stepWeather(w, 0.5, rand);
    seen.add(w.kind);
    expect(["clear", "cloudy", "rain", "fog", "snow", "thunderstorm"]).toContain(w.kind);
    expect(w.blend).toBeGreaterThanOrEqual(0);
    expect(w.blend).toBeLessThanOrEqual(1);
  }
  expect(seen.size).toBeGreaterThan(2);
});

test("street lights stand beside roads at intervals, not on footpaths", () => {
  const roads = [
    { id: "1:0", kind: "residential", width: 5, points: [0, 0, 200, 0] },
    { id: "2:0", kind: "footway", width: 1.5, points: [0, 50, 200, 50] },
  ];
  const lamps = placeStreetLights(roads);
  expect(lamps.length).toBeGreaterThanOrEqual(6);
  expect(lamps.length).toBeLessThanOrEqual(8);
  for (const l of lamps) {
    expect(Math.abs(l.z)).toBeGreaterThan(2.5); // beside the carriageway
    expect(Math.abs(l.z)).toBeLessThan(4);
  }
});

test("a street lamp is never left standing in another road (at a junction, say)", () => {
  // a main road east-west, and a side road running north from it: lamps along the main road at
  // the junction would land in the side road
  const main = { id: "1", kind: "primary", width: 6.5, points: [-200, 0, 200, 0] };
  const side = { id: "2", kind: "residential", width: 5, points: [0, 0, 0, -200] };
  const lamps = placeStreetLights([main, side]);
  for (const l of lamps) {
    const inSide = Math.abs(l.x) < side.width / 2 + 0.5 && l.z < 0 && l.z > -200;
    const inMain = Math.abs(l.z) < main.width / 2 + 0.5 && Math.abs(l.x) < 200;
    expect(inSide || inMain).toBe(false);
  }
  expect(lamps.length).toBeGreaterThan(5);
});

test("God Mode's weather, let go, changes again within minutes, not hours", async () => {
  const { holdWeather, newWeather } = await import("./sky");
  const w = newWeather();
  holdWeather(w, "rain");
  expect(w.kind).toBe("rain");
  holdWeather(w, undefined, () => 0.5);
  expect(w.left).toBeLessThan(300);
  holdWeather(w, undefined, () => 0.5); // (not held: left alone)
  expect(w.left).toBe(165);
});
