import { expect, test } from "vitest";
import { SUBSTANCES, effects, newHabit, step, take } from "./substances";

test("the substances go by their real names", () => {
  expect(SUBSTANCES.map((s) => s.name)).toEqual([
    "Cannabis",
    "Cocaine",
    "Speed",
    "MDMA",
    "Ketamine",
    "Heroin",
    "LSD",
    "Magic mushrooms",
  ]);
});

test("sober, nothing is changed", () => {
  const e = effects(newHabit());
  expect(e).toMatchObject({ pace: 1, resist: 1, regen: 1, spread: 1, wobble: 0 });
  expect(e.filter).toBe("none");
});

test("you can only take what you have", () => {
  const h = newHabit();
  expect(take(h, "cocaine")).toBe(false);
  h.stash.cocaine = 1;
  expect(take(h, "cocaine")).toBe(true);
  expect(h.stash.cocaine).toBe(0);
});

test("stimulants make you quicker and twitchier, then let you down", () => {
  const h = newHabit();
  h.stash.cocaine = 1;
  take(h, "cocaine");
  const high = effects(h);
  expect(high.pace).toBeGreaterThan(1.3);
  expect(high.spread).toBeGreaterThan(1);
  expect(high.filter).toMatch(/saturate/);
  step(h, 31); // cocaine wears off after 30 s
  expect(effects(h).pace).toBeLessThan(1); // the come-down
  step(h, 21);
  expect(effects(h).pace).toBe(1);
});

test("speed lasts longer than cocaine", () => {
  const s = SUBSTANCES.find((x) => x.id === "speed")!;
  const c = SUBSTANCES.find((x) => x.id === "cocaine")!;
  expect(s.lasts).toBeGreaterThan(c.lasts);
});

test("heroin numbs pain and slows you, and leaves you sick after", () => {
  const h = newHabit();
  h.stash.heroin = 1;
  take(h, "heroin");
  const e = effects(h);
  expect(e.resist).toBeLessThan(0.6);
  expect(e.regen).toBeGreaterThan(2);
  expect(e.pace).toBeLessThan(1);
  expect(e.filter).toMatch(/blur/);
  step(h, 46);
  expect(effects(h).resist).toBeGreaterThan(1); // withdrawal: everything hurts more
});

test("ketamine leaves you slow, numb and swaying", () => {
  const h = newHabit();
  h.stash.ketamine = 1;
  take(h, "ketamine");
  const e = effects(h);
  expect(e.pace).toBeLessThan(0.7);
  expect(e.resist).toBeLessThan(1);
  expect(e.wobble).toBeGreaterThan(0.4);
});

test("cannabis slows you a little and colours the world a little", () => {
  const h = newHabit();
  h.stash.cannabis = 1;
  take(h, "cannabis");
  const e = effects(h);
  expect(e.pace).toBeLessThan(1);
  expect(e.pace).toBeGreaterThan(0.8);
  expect(e.filter).not.toBe("none");
});

test("MDMA lifts the colours and you, and lets you down after", () => {
  const h = newHabit();
  h.stash.mdma = 1;
  take(h, "mdma");
  expect(effects(h).filter).toMatch(/saturate/);
  expect(effects(h).pace).toBeGreaterThan(1);
  step(h, 61);
  expect(effects(h).filter).toMatch(/saturate\(0/);
});

test.each(["lsd", "mushrooms"] as const)("%s turns the colours and sways the view, nothing else", (id) => {
  const h = newHabit();
  h.stash[id] = 1;
  take(h, id);
  step(h, 1);
  const a = effects(h);
  expect(a.filter).toMatch(/hue-rotate/);
  expect(a.wobble).toBeGreaterThan(0.5);
  expect([a.pace, a.resist, a.regen]).toEqual([1, 1, 1]);
  step(h, 2);
  expect(effects(h).filter).not.toBe(a.filter);
});

test("taking more while it lasts adds time and costs health", () => {
  const h = newHabit();
  h.stash.speed = 3;
  take(h, "speed");
  expect(h.harm).toBe(0);
  take(h, "speed");
  expect(h.harm).toBe(15);
  expect(h.active.find((a) => a.id === "speed")!.left).toBeGreaterThan(90);
});

test("mixing two adds both effects and costs health", () => {
  const h = newHabit();
  h.stash.cocaine = 1;
  h.stash.heroin = 1;
  take(h, "cocaine");
  take(h, "heroin");
  const e = effects(h);
  expect(e.filter).toMatch(/saturate/);
  expect(e.filter).toMatch(/blur/);
  expect(h.harm).toBeGreaterThan(0);
});

// --- sanity: it runs down without a dose, a dose lifts it, the come-down takes a little ---
import { SANITY_GRACE, sanityLift } from "./substances";

test("you start with full sanity", () => expect(newHabit().sanity).toBe(100));

test("it holds for a while, then runs down when you have not taken anything", () => {
  const h = newHabit();
  step(h, SANITY_GRACE - 1);
  expect(h.sanity).toBe(100);
  step(h, 60);
  expect(h.sanity).toBeLessThan(100);
  const a = h.sanity;
  step(h, 60);
  expect(h.sanity).toBeLessThan(a);
});

test("taking something lifts it, the stronger the more, up to full", () => {
  expect(sanityLift("lsd")).toBeGreaterThan(sanityLift("cannabis"));
  const h = newHabit();
  h.sanity = 50;
  h.stash.cocaine = 1;
  take(h, "cocaine");
  expect(h.sanity).toBe(50 + sanityLift("cocaine"));
  h.sanity = 95;
  h.stash.lsd = 1;
  take(h, "lsd");
  expect(h.sanity).toBe(100);
});

test("it does not run down while something is working", () => {
  const h = newHabit();
  step(h, SANITY_GRACE + 100);
  h.stash.lsd = 1;
  take(h, "lsd");
  const lifted = h.sanity;
  step(h, 60);
  expect(h.sanity).toBe(lifted);
});

test("the come-down knocks a little off and keeps it slipping", () => {
  const h = newHabit();
  h.sanity = 80;
  h.stash.speed = 1;
  take(h, "speed");
  const high = h.sanity;
  step(h, 61); // speed wears off after 60 s
  expect(h.sanity).toBeLessThan(high);
  expect(h.sanity).toBeGreaterThan(high - 10); // only slightly
  const start = h.sanity;
  step(h, 10);
  expect(h.sanity).toBeLessThan(start);
});

test("taking something again resets the time before it starts running down", () => {
  const h = newHabit();
  step(h, SANITY_GRACE + 100);
  h.stash.cannabis = 1;
  take(h, "cannabis");
  step(h, 60 + SANITY_GRACE - 1); // worn off, still within the grace after it
  const held = h.sanity;
  step(h, 0.5);
  expect(h.sanity).toBe(held);
});

test("low sanity sways and greys the view and spoils your aim", () => {
  const h = newHabit();
  h.sanity = 10;
  const e = effects(h);
  expect(e.wobble).toBeGreaterThan(0.3);
  expect(e.filter).toMatch(/grayscale/);
  expect(e.spread).toBeGreaterThan(1);
  h.sanity = 80;
  expect(effects(h).filter).toBe("none");
});

test("at no sanity you break down", () => {
  const h = newHabit();
  h.sanity = 0.5;
  step(h, SANITY_GRACE + 60);
  expect(h.sanity).toBe(0);
  expect(h.breakdown).toBe(true);
});

import { findSubstance } from "./substances";

test("a substance found by its id, its name, a start of either, or what people call it", () => {
  expect(findSubstance("cocaine")).toBe("cocaine");
  expect(findSubstance("Magic mushrooms")).toBe("mushrooms");
  expect(findSubstance("mush")).toBe("mushrooms");
  expect(findSubstance("LSD")).toBe("lsd");
  expect(findSubstance("weed")).toBe("cannabis");
  expect(findSubstance("coke")).toBe("cocaine");
  expect(findSubstance("acid")).toBe("lsd");
  expect(findSubstance("shrooms")).toBe("mushrooms");
  expect(findSubstance("ket")).toBe("ketamine");
  expect(findSubstance("pistol")).toBeUndefined();
  expect(findSubstance("")).toBeUndefined();
});

test("too much and you overdose: warned first, then down", async () => {
  const { newHabit, take, loadOf, OD_LIMIT } = await import("./substances");
  const h = newHabit();
  h.stash.heroin = 5;
  take(h, "heroin"); // 1.5
  expect(h.warning).toBeUndefined();
  take(h, "heroin"); // 3: the warning
  expect(h.warning).toMatch(/overdose/);
  expect(h.harm).toBeLessThan(100);
  h.warning = undefined;
  take(h, "heroin"); // 4.5: over
  expect(h.harm).toBeGreaterThanOrEqual(1000);
  expect(h.active).toEqual([]); // you come round clean
  expect(loadOf(h)).toBeLessThan(OD_LIMIT);
});

test("a joint or two is nowhere near an overdose", async () => {
  const { newHabit, take } = await import("./substances");
  const h = newHabit();
  h.stash.cannabis = 3;
  take(h, "cannabis");
  take(h, "cannabis");
  expect(h.warning).toBeUndefined();
  expect(h.harm).toBeLessThan(100);
});
