import { expect, test } from "vitest";
import { createImpairment, profileOf } from "./impairment";
import { newHabit, take } from "./substances";

const seeded = (seed = 1) => () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
const high = (id: Parameters<typeof take>[1]) => {
  const h = newHabit();
  h.stash[id] = 1;
  take(h, id);
  return h;
};

test("sober, the controls are your own", () => {
  const imp = createImpairment(seeded());
  const h = newHabit();
  for (let k = 0; k < 600; k++) imp.step(1 / 60, h, 0, true, true, true);
  expect(imp.move(0.5, -1, 1 / 60)).toEqual([0.5, -1]);
  expect(imp.steer(0.3, 1 / 60)).toBeCloseTo(0.3);
  expect(imp.now().down).toBe(0);
});

test("on ketamine you trip over, more than once a minute's walk", () => {
  const imp = createImpairment(seeded(7));
  const h = high("ketamine");
  let trips = 0;
  for (let k = 0; k < 60 * 60; k++) if (imp.step(1 / 60, h, 0, true, true, true).hurt) trips++;
  expect(trips).toBeGreaterThan(1);
});

test("on LSD left and right swap now and then", () => {
  const imp = createImpairment(seeded(3));
  const h = high("lsd");
  let swapped = 0;
  for (let k = 0; k < 60 * 60; k++) if (imp.step(1 / 60, h, 0, true, true, false).swapped) swapped++;
  expect(swapped).toBeGreaterThan(0);
  expect(swapped).toBeLessThan(60 * 60); // not all the time
});

test("on heroin you nod off, and while you're gone your feet don't move", () => {
  const imp = createImpairment(seeded(5));
  const h = high("heroin");
  let nodded = false;
  for (let k = 0; k < 60 * 60 && !nodded; k++) nodded = imp.step(1 / 60, h, 0, true, false, false).nod > 0.5;
  expect(nodded).toBe(true);
  expect(imp.move(0, -1, 1 / 60)).toEqual([0, 0]);
});

test("drink slows you and makes you wander; a pint or two hardly", () => {
  expect(profileOf(newHabit(), 2).drift).toBe(0);
  expect(profileOf(newHabit(), 10).drift).toBeGreaterThan(0.1);
  expect(profileOf(newHabit(), 10).lag).toBeGreaterThan(0.2);
});

test("speed makes you shaky, not slow", () => {
  const p = profileOf(high("speed"));
  expect(p.tremor).toBeGreaterThan(0.5);
  expect(p.lag).toBe(0);
});

test("nodding off comes on over a moment, not all at once", () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const imp = createImpairment(seeded(seed));
    const h = high("heroin");
    let first = 0;
    for (let k = 0; k < 60 * 60 * 3 && first === 0; k++) first = imp.step(1 / 60, h, 0, true, false, false).nod;
    if (first > 0) expect(first).toBeLessThan(0.2); // the first frame of a nod: barely begun
  }
});
