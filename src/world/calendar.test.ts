import { expect, test } from "vitest";
import { dateOf, dateText, dayNumber, moonAt, moonPhase, scatterStars } from "./calendar";
import { stepClock, sunAt } from "./sky";

test("day numbers and dates go both ways, weekdays included", () => {
  const n = dayNumber(2026, 12, 12);
  expect(dateOf(n)).toEqual({ year: 2026, month: 12, day: 12, weekday: 6 }); // a Saturday
  expect(dateOf(n + 20)).toMatchObject({ year: 2027, month: 1, day: 1 });
  expect(dateOf(dayNumber(2028, 2, 28) + 1)).toMatchObject({ month: 2, day: 29 }); // a leap year
});

test("the date reads plainly", () => expect(dateText(dayNumber(2026, 12, 12))).toBe("Sat 12 Dec 2026"));

test("passing midnight turns the date over", () => {
  const c = { minutes: 23 * 60 + 59, day: 100 };
  stepClock(c, 4);
  expect(c.day).toBe(101);
  expect(c.minutes).toBeCloseTo(1);
});

test("the moon's phase follows the real cycle: new on 11 January 2024, full on 25 January 2024", () => {
  const nw = moonPhase(dayNumber(2024, 1, 11), 12 * 60);
  expect(Math.min(nw.phase, 1 - nw.phase)).toBeLessThan(0.02);
  expect(nw.illumination).toBeLessThan(0.02);
  expect(nw.name).toBe("New moon");
  const full = moonPhase(dayNumber(2024, 1, 25), 18 * 60);
  expect(Math.abs(full.phase - 0.5)).toBeLessThan(0.02);
  expect(full.illumination).toBeGreaterThan(0.98);
  expect(full.name).toBe("Full moon");
  expect(moonPhase(dayNumber(2024, 1, 18), 12 * 60).name).toBe("First quarter");
  expect(moonPhase(dayNumber(2024, 1, 15), 12 * 60).waxing).toBe(true);
  expect(moonPhase(dayNumber(2024, 1, 29), 12 * 60).waxing).toBe(false);
});

test("a full moon stands opposite the sun; a new moon sits with it", () => {
  const fullDay = dayNumber(2024, 1, 25);
  const m = moonAt(fullDay, 0);
  const s = sunAt(0);
  expect(m.x * s.x + m.y * s.y + m.z * s.z).toBeLessThan(-0.9);
  const newDay = dayNumber(2024, 1, 11);
  const n = moonAt(newDay, 12 * 60);
  const s2 = sunAt(12 * 60);
  expect(n.x * s2.x + n.y * s2.y + n.z * s2.z).toBeGreaterThan(0.9);
});

test("stars are scattered over the sky above the horizon, the same every time", () => {
  const a = scatterStars(1500, 7);
  expect(a).toEqual(scatterStars(1500, 7));
  expect(a).toHaveLength(1500);
  for (const s of a) {
    expect(Math.hypot(s.x, s.y, s.z)).toBeCloseTo(1);
    expect(s.y).toBeGreaterThan(-0.15);
    expect(s.brightness).toBeGreaterThan(0);
    expect(s.brightness).toBeLessThanOrEqual(1);
  }
  expect(a.filter((s) => s.brightness > 0.8).length).toBeLessThan(a.length / 10); // few bright ones
});
