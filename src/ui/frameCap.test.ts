import { expect, test } from "vitest";
import { createFrameCap } from "./frameCap";

/** How many of a second's screen refreshes at `hz` are drawn under `cap`. */
const drawnIn = (hz: number, cap: number, seconds = 1) => {
  const due = createFrameCap();
  let n = 0;
  for (let i = 0; i < hz * seconds; i++) if (due(1000 + (i * 1000) / hz, cap)) n++;
  return n;
};

test("with no limit every refresh is drawn", () => {
  expect(drawnIn(144, 0)).toBe(144);
});

test("limited to 30 on a 60 Hz screen, every other refresh is drawn", () => {
  const due = createFrameCap();
  const shown = Array.from({ length: 6 }, (_, i) => due(1000 + (i * 1000) / 60, 30));
  expect(shown).toEqual([true, false, true, false, true, false]);
});

test("the limit holds on faster screens, on average", () => {
  expect(drawnIn(144, 60, 2)).toBeGreaterThanOrEqual(118);
  expect(drawnIn(144, 60, 2)).toBeLessThanOrEqual(121);
  expect(drawnIn(120, 30, 2)).toBe(60);
});

test("a slower screen than the limit is drawn at its own rate", () => {
  expect(drawnIn(50, 60)).toBe(50);
});

test("after a stall (a hitch, the tab in the background) it doesn't rush to catch up", () => {
  const due = createFrameCap();
  due(1000, 30);
  expect(due(3000, 30)).toBe(true);
  expect(due(3000 + 1000 / 60, 30)).toBe(false);
});
