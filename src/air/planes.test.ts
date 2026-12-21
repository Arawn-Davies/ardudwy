import { expect, test } from "vitest";
import { AIRFIELD, CRASH_CHANCE, newFlight, stepPlane } from "./planes";

const flat = () => 0;
const away = { x: 5000, y: 0, z: -5000 }; // a player nowhere near

const fly = (plane: ReturnType<typeof newFlight>, seconds: number, player = away) => {
  const events: string[] = [];
  for (let k = 0; k < seconds * 20; k++) {
    const e = stepPlane(plane, 0.05, player, flat);
    if (e) events.push(e);
  }
  return events;
};

test("the chance of a plane coming for you is one in a hundred", () => expect(CRASH_CHANCE).toBe(0.01));

test("a flight is decided at the start: almost never a crash", () => {
  expect(newFlight(1, () => 0.5).crash).toBe(false);
  expect(newFlight(1, () => 0.0099).crash).toBe(true);
  expect(newFlight(1, () => 0.01).crash).toBe(false);
});

test("a plane takes off from Llanbedr and climbs away", () => {
  const p = newFlight(2, () => 0.5);
  expect(Math.hypot(p.x - AIRFIELD.x, p.z - AIRFIELD.z)).toBeLessThan(50);
  expect(p.y).toBeLessThan(5);
  fly(p, 40);
  expect(p.y).toBeGreaterThan(100);
  expect(Math.hypot(p.x - AIRFIELD.x, p.z - AIRFIELD.z)).toBeGreaterThan(1000);
});

test("it flies its circuit and comes back down to land at the airfield", () => {
  const p = newFlight(3, () => 0.5);
  const events = fly(p, 900);
  expect(events).toContain("landed");
});

test("a plane that comes for you dives on you and hits", () => {
  const me = { x: 0, y: 0, z: 0 };
  const p = newFlight(4, () => 0.001);
  const events = fly(p, 600, me);
  expect(events).toContain("crash");
  expect(Math.hypot(p.x - me.x, p.z - me.z)).toBeLessThan(15);
});

test("a plane that is not coming for you does not hit you even if you stand under its path", () => {
  const me = { x: 0, y: 0, z: 0 }; // its circuit passes over the town
  const p = newFlight(5, () => 0.5);
  expect(fly(p, 900, me)).not.toContain("crash");
});

test("airliners fly their wider circuit and come back to land too", () => {
  for (const kind of ["twinjet", "trijet"] as const) {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const p = newFlight(0, rand, kind);
    p.crash = false;
    let landed = false, top = 0;
    for (let t = 0; t < 3600 && !landed; t += 0.1) {
      landed = stepPlane(p, 0.1, { x: 1e6, y: 0, z: 1e6 }, () => 0) === "landed";
      top = Math.max(top, p.speed);
    }
    expect(landed).toBe(true);
    expect(top).toBeGreaterThan(140); // a jet's cruise, not a light aircraft's
  }
});

test("a circuit round an airfield far from the origin stays round it, a jet's widened about the airfield", async () => {
  const { circuitPoints } = await import("./planes");
  const at = { x: 20000, z: -30000, heading: 0 };
  const mid = () => 0.5;
  for (const jet of [false, true]) {
    const route = circuitPoints(undefined, at, jet, mid);
    // every waypoint within the circuit's reach of the airfield (a jet's three times as wide), none near the origin
    for (const p of route) expect(Math.hypot(p.x - at.x, p.z - at.z)).toBeLessThan(jet ? 30000 : 12000);
  }
});
