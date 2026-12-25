import { expect, test } from "vitest";
import { TAKES } from "../audio/catalogue";
import { VOICE_NUMBERS } from "../audio/hear";
import { createMenu, createPlayer, settings, soundFrame } from "./port";

const places = { places: [{ name: "Harlech", kind: "town", x: 0, z: 0 }], areas: [] };
const flat = () => 10;
const still = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, run: false, jump: false };
/** What's sounding: the sound's name and how loud, a voice each. */
const heard = (paused = false, away = false) => {
  const v = soundFrame(1 / 60, paused, away);
  expect(v.length % VOICE_NUMBERS).toBe(0);
  return Array.from({ length: v.length / VOICE_NUMBERS }, (_, k) => ({ name: TAKES[v[k * VOICE_NUMBERS + 1]].name, gain: v[k * VOICE_NUMBERS + 2] }));
};
const names = (...a: Parameters<typeof heard>) => heard(...a).filter((v) => v.gain > 0).map((v) => v.name);

test("the ports hear what the web game does: your feet, your car, its horn, its door", () => {
  const p = createPlayer(0, 0, flat, places);
  const steps = new Set<string>();
  for (let k = 0; k < 120; k++) {
    p.step({ ...still, moveY: -1 }, 1 / 60);
    names().forEach((n) => steps.add(n));
  }
  expect([...steps].some((n) => n.startsWith("step-"))).toBe(true);
  // back to the car it started beside
  for (let k = 0; k < 120; k++) (p.step({ ...still, moveY: 1 }, 1 / 60), names());
  const seen = new Set<string>();
  for (let k = 0; k < 120 && !seen.has("engine-idle"); k++) {
    const v = p.step({ ...still, use: k === 0 }, 1 / 60);
    if (k === 0) expect(v.mode).toBe("drive");
    names().forEach((n) => seen.add(n));
  }
  expect([...seen]).toEqual(expect.arrayContaining(["car-door", "engine-idle"]));
  p.step({ ...still, horn: true }, 1 / 60);
  expect(names()).toContain("horn");
});

test("paused, only the menu's own sounds; with another window in front, nothing, unless it's asked for", () => {
  const p = createPlayer(0, 0, flat, places);
  const menu = createMenu("");
  for (let k = 0; k < 200; k++) (p.step({ ...still, moveY: -1 }, 1 / 60), heard());
  expect(names(true)).toEqual([]);
  menu.command("toggle");
  expect(names(true)).toEqual(["choose"]);
  menu.command("down");
  expect(names(true)).toContain("tick");
  menu.command("down");
  expect(names(true, true)).toEqual([]);
  settings.soundAway = true;
  menu.command("down");
  expect(names(true, true)).toContain("tick");
  settings.soundAway = false;
});
