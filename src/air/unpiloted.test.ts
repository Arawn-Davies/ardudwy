import { expect, test } from "vitest";
import { stepUnpiloted, velocityOf } from "./airport";
import { newAircraft } from "./flight";

const flat = () => 0;
const none = () => undefined;
const dry = () => false;
const go = (a: ReturnType<typeof newAircraft>, seconds: number, into: () => { x: number; z: number } | undefined = none) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    const ev = stepUnpiloted(a, 1 / 60, flat, into, dry);
    if (ev) return { ev, t };
  }
  return undefined;
};

test("left on the runway as it goes, an aircraft rolls on to a stop, as good as parked", () => {
  const a = Object.assign(newAircraft(0, 0, 0, flat), { grounded: true, speed: 18, throttle: 0.6 });
  expect(go(a, 120)?.ev).toBe("stopped");
  expect(a.wrecked).toBeFalsy();
  expect(Math.hypot(a.x, a.z)).toBeGreaterThan(20);
  expect(a.speed).toBe(0);
});

test("left in the air it comes down, and that's the end of it; into a building at speed, too", () => {
  const up = Object.assign(newAircraft(0, 0, 0, flat), { grounded: false, y: 200, speed: 45, throttle: 0.7 });
  expect(go(up, 300)?.ev).toBe("crash");
  expect(up.wrecked).toBe(true);
  const taxi = Object.assign(newAircraft(0, 0, 0, flat), { grounded: true, speed: 20 });
  expect(go(taxi, 5, () => ({ x: 0, z: 0 }))?.ev).toBe("crash");
});

test("you leave it with its speed", () => {
  const a = Object.assign(newAircraft(0, 0, 0, flat, Math.PI / 2), { grounded: true, speed: 20 });
  expect(velocityOf(a).x).toBeCloseTo(-20);
  expect(velocityOf(a).z).toBeCloseTo(0);
});
