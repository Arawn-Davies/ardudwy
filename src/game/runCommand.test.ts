import { GOD_DEFAULTS, parseGod } from "./god";
import { expect, test } from "vitest";
import { newHabit } from "../items/substances";
import { type CommandDeps, runCommand } from "./runCommand";

const deps = () => {
  const at = { x: 0, z: 0 };
  let health = 50;
  let wanted = 0;
  let godOn = false;
  const given: string[] = [];
  const d: CommandDeps = {
    teleport: (x, z) => Object.assign(at, { x, z }),
    spots: () => [{ name: "Barmouth", x: 10, z: 20 }],
    combat: {
      give: (id) => (given.push(id), true),
      equip: () => true,
      current: () => ({ id: "pistol", name: "Pistol" }),
      setHealth: (h) => (health = h),
      setWanted: (l) => (wanted = l),
      view: () => ({ health, wanted }),
    },
    habit: newHabit(),
    wallet: { cash: 0 },
    clock: { minutes: 0 },
    god: { on: () => godOn, set: (on) => (godOn = on) },
  };
  return { d, at, given, god: () => godOn };
};

test("tp by name and by coordinates", () => {
  const { d, at } = deps();
  expect(runCommand("tp barm", d)).toEqual(["Arrived at Barmouth"]);
  expect(at).toEqual({ x: 10, z: 20 });
  runCommand("tp 5 -7", d);
  expect(at).toEqual({ x: 5, z: -7 });
});

test("money, time, god, and what a port lacks", () => {
  const { d, god } = deps();
  runCommand("money 12.5", d);
  expect(d.wallet.cash).toBe(12.5);
  runCommand("time 7:30", d);
  expect(d.clock.minutes).toBe(450);
  runCommand("god on", d);
  expect(god()).toBe(true);
  expect(runCommand("disaster gale", d)[0]).toMatch(/^!/);
  expect(runCommand("spawn car", d)[0]).toMatch(/^!/);
});

test("give all hands over every weapon", () => {
  const { d, given } = deps();
  runCommand("give all", d);
  expect(given.length).toBeGreaterThan(3);
});

test("a bare give says how to use it, and gives nothing", () => {
  const { d, given } = deps();
  expect(runCommand("give", d)[0]).toContain("! /give");
  expect(given).toEqual([]);
});

test("spawn motorbike puts a motorbike beside you", () => {
  const asked: string[] = [];
  const out = runCommand("spawn motorbike", { spawn: (k: string) => (asked.push(k), `a ${k}`) } as never);
  expect(asked).toEqual(["motorbike"]);
  expect(out).toEqual(["a motorbike"]);
});

test("tp leics accepts the slash and bypasses local place matching", () => {
  const { d, at } = deps();
  expect(runCommand("/tp leics",d)[0]).toContain("unavailable");
  let count = 0;
  d.travelTo = () => { count++; return true; };
  for (const line of ["/tp leics","tp LEICS","/tp Leicestershire"])
    expect(runCommand(line,d)[0]).toContain("Travelling");
  expect(count).toBe(3);
  runCommand("/tp 4 -8",d);
  expect(at).toEqual({x:4,z:-8});
});

test("named times, clock times and invalid times", () => {
  const { d } = deps();
  for (const [arg, minutes] of Object.entries({Morning:480,noon:720,afternoon:900,evening:1080,midnight:0,"21:05":1265,"0830":510})) {
    runCommand("/time "+arg,d);
    expect(d.clock.minutes).toBe(minutes);
  }
  for(const arg of ["25:10","12:60","dinertime","12:","noon extra"]) {
    expect(runCommand("/time "+arg,d)[0]).toContain("! /time");
    expect(d.clock.minutes).toBe(510);
  }
  expect(runCommand("/help",d).every(l => l.startsWith("/"))).toBe(true);
});

test("every debug setting can round trip through slash commands and saves", () => {
  const { d } = deps();
  const state = { ...GOD_DEFAULTS };
  d.debug = { god: () => state, set: k => v => { state[k] = v; }, drunk: { units: 0 }, repairCar: () => true };
  for (const [key, value] of Object.entries(state)) {
    const option = key === "on" ? "enabled" : key;
    const wanted = typeof value === "boolean" ? !value : key === "weather" ? "snow" : 2;
    const arg = typeof wanted === "boolean" ? wanted ? "on" : "off" : wanted;
    runCommand("/debug " + option + " " + arg, d);
    expect(parseGod(JSON.stringify(state))[key as keyof typeof state]).toBe(wanted);
  }
  runCommand("/superjump off", d);
  runCommand("/moongravity off", d);
  expect(state.superJump || state.moonGravity).toBe(false);
  expect(runCommand("/debug carpower Infinity", d)[0]).toMatch(/^!/);
  expect(state.carPower).toBe(2);
});

test("earthquake commands forward fractional magnitudes and reject invalid input", () => {
  const { d } = deps();
  const hits: unknown[] = [];
  d.disaster = (kind, magnitude) => { hits.push([kind, magnitude]); };
  for (const line of ["/earthquake 7.5", "/disaster earthquake 5", "/earthquake 12", "/disaster gale 3"]) runCommand(line, d);
  expect(hits).toEqual([["earthquake", 7.5], ["earthquake", 5]]);
});
