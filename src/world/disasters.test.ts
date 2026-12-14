import { expect, test } from "vitest";
import { DISASTER_CHANCE, type Disaster, createDisasterRun, intensityOf, rollDisaster } from "./disasters";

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

test("turning the clock back ends a disaster, not leaves it hanging", () => {
  const said: string[] = [];
  const run = createDisasterRun({ say: (t) => said.push(t) });
  const w = { weather: { kind: "clear", next: "clear", blend: 1, left: 100 }, habit: { sanity: 100 }, rand: () => 0.99 };
  run.start({ kind: "gale", start: 14 * 60, length: 0 });
  run.step(14 * 60 + 5, 1, 0, w);
  expect(run.current()).toBeDefined();
  run.step(9 * 60, 1, 0, w); // the clock set back to 09:00
  expect(run.current()).toBeUndefined();
});

test("a gale brings the rain in over the usual blend, and a second disaster doesn't cut the first off", () => {
  const said: string[] = [];
  const run = createDisasterRun({ say: (t) => said.push(t) });
  const w = { weather: { kind: "clear", next: "clear", blend: 1, left: 100 }, habit: { sanity: 100 }, rand: () => 0.99 };
  run.start({ kind: "gale", start: 14 * 60, length: 0 });
  run.step(14 * 60 + 30, 1, 0, w);
  expect(w.weather.next).toBe("rain");
  expect(w.weather.blend).toBe(0); // blending, not rain at once
  run.start({ kind: "surge", start: 14 * 60 + 30, length: 0 });
  expect(run.current()?.kind).toBe("gale");
});
