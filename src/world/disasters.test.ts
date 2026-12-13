import { expect, test } from "vitest";
import { DISASTER_CHANCE, type Disaster, intensityOf, rollDisaster } from "./disasters";

test("each hour there's a 1% chance of a disaster", () => {
  expect(DISASTER_CHANCE).toBe(0.01);
  let s = 7;
  const rand = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  let n = 0;
  for (let i = 0; i < 100000; i++) if (rollDisaster(rand, 0)) n++;
  expect(n / 100000).toBeGreaterThan(0.008);
  expect(n / 100000).toBeLessThan(0.012);
});

test("there are storm surges, earthquakes and gales", () => {
  const roll = (pick: number) => {
    const seq = [0.001, pick];
    return rollDisaster(() => seq.shift() ?? 0, 0)!.kind;
  };
  expect([roll(0.1), roll(0.5), roll(0.9)]).toEqual(["surge", "earthquake", "gale"]);
});

test("a disaster builds, peaks and dies away", () => {
  const d: Disaster = { kind: "surge", start: 100, length: 60 };
  expect(intensityOf(d, 99)).toBe(0);
  expect(intensityOf(d, 100)).toBe(0);
  expect(intensityOf(d, 130)).toBeCloseTo(1, 1);
  expect(intensityOf(d, 115)).toBeGreaterThan(0.3);
  expect(intensityOf(d, 115)).toBeLessThan(1);
  expect(intensityOf(d, 160)).toBe(0);
  expect(intensityOf(d, 200)).toBe(0);
});
