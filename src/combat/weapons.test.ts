import { expect, test } from "vitest";
import { SLOTS, WEAPONS, canFire, cycle, equip, give, newArsenal, pull, select, slotsOf, weapon, wheelPick } from "./weapons";

test("there is a good range of weapons, each in a slot", () => {
  expect(WEAPONS.length).toBeGreaterThanOrEqual(14);
  for (const w of WEAPONS) expect(SLOTS).toContain(w.slot);
  for (const s of SLOTS) expect(WEAPONS.some((w) => w.slot === s)).toBe(true);
  expect(new Set(WEAPONS.map((w) => w.id)).size).toBe(WEAPONS.length);
});

test("the melee slot mixes the real and the ridiculous, all short range and quiet", () => {
  const melee = WEAPONS.filter((w) => w.slot === "melee");
  expect(melee.length).toBeGreaterThanOrEqual(8);
  expect(melee.some((w) => w.silly)).toBe(true);
  expect(melee.some((w) => !w.silly && w.id !== "fists")).toBe(true);
  for (const w of melee) {
    expect(w.range).toBeLessThan(3);
    expect(w.loud).toBe(false);
  }
});

test("guns reach further than any melee weapon, and a shotgun fires a spread of pellets", () => {
  const furthestMelee = Math.max(...WEAPONS.filter((w) => w.slot === "melee").map((w) => w.range));
  for (const w of WEAPONS.filter((w) => w.slot !== "melee")) expect(w.range).toBeGreaterThan(furthestMelee * 5);
  expect(weapon("shotgun").pellets).toBeGreaterThan(4);
  expect(weapon("rifle").range).toBeGreaterThan(weapon("pistol").range);
});

test("you start with fists and a pistol, and only own what you pick up", () => {
  const a = newArsenal();
  expect(a.current.id).toBe("fists");
  expect([...a.owned].sort()).toEqual(["fists", "pistol"]);
  expect(equip(a, "machete")).toBe(false);
  expect(a.current.id).toBe("fists");
  expect(give(a, "machete")).toBe(true);
  expect(give(a, "machete")).toBe(false); // already had it
  expect(equip(a, "machete")).toBe(true);
  expect(a.current.id).toBe("machete");
});

test("number keys choose a slot, keeping the weapon last used in it", () => {
  const a = newArsenal();
  give(a, "leek");
  equip(a, "leek");
  select(a, 2);
  expect(a.current.id).toBe("pistol");
  select(a, 1);
  expect(a.current.id).toBe("leek");
  select(a, 3); // no shotgun yet: no change
  expect(a.current.id).toBe("leek");
});

test("the wheel shows each slot you have something in, and cycles within a slot", () => {
  const a = newArsenal();
  give(a, "cricket_bat");
  give(a, "shotgun");
  const slots = slotsOf(a);
  expect(slots.map((s) => s.slot)).toEqual(SLOTS);
  expect(slots.find((s) => s.slot === "melee")!.weapons).toEqual(["fists", "cricket_bat"]);
  expect(slots.find((s) => s.slot === "rifle")!.weapons).toEqual([]);
  cycle(a, "melee", 1);
  expect(slotsOf(a).find((s) => s.slot === "melee")!.chosen).toBe("cricket_bat");
  cycle(a, "melee", 1);
  expect(slotsOf(a).find((s) => s.slot === "melee")!.chosen).toBe("fists");
});

test("pointing the mouse picks a segment of the wheel, clockwise from the top", () => {
  expect(wheelPick(0, -50, 5)).toBe(0); // straight up
  expect(wheelPick(50, 0, 4)).toBe(1); // right
  expect(wheelPick(0, 50, 4)).toBe(2); // down
  expect(wheelPick(-50, 0, 4)).toBe(3); // left
  expect(wheelPick(2, 3, 4)).toBeUndefined(); // too close to the middle to say
});

test("a weapon cannot be used again until it is ready", () => {
  const a = newArsenal();
  select(a, 2);
  expect(canFire(a, 10)).toBe(true);
  pull(a, 10);
  expect(canFire(a, 10 + a.current.cooldown / 2)).toBe(false);
  expect(canFire(a, 10 + a.current.cooldown)).toBe(true);
});

// --- ammunition ---
import { ammoOf, fireRound, reload, stepReload } from "./weapons";

test("guns hold a magazine and spare rounds; fists and clubs need none", () => {
  const a = newArsenal();
  expect(ammoOf(a, "pistol")).toEqual({ mag: weapon("pistol").magazine, spare: weapon("pistol").magazine! * 3 });
  expect(weapon("fists").magazine).toBeUndefined();
  for (const w of WEAPONS) if (w.slot !== "melee") expect(w.magazine, w.id).toBeGreaterThan(0);
});

test("each shot uses a round; an empty gun clicks, then reloads from the spares over a moment", () => {
  const a = newArsenal();
  select(a, 2);
  const mag = weapon("pistol").magazine!;
  for (let i = 0; i < mag; i++) expect(fireRound(a, i, false)).toBe("fired");
  expect(fireRound(a, 100, false)).toBe("empty"); // starts the reload
  expect(a.reloadingUntil).toBeGreaterThan(100);
  expect(fireRound(a, 100.1, false)).toBe("reloading");
  stepReload(a, 100 + weapon("pistol").reload! + 0.01);
  expect(ammoOf(a, "pistol")).toEqual({ mag, spare: mag * 2 });
});

test("with nothing left at all, it just clicks", () => {
  const a = newArsenal();
  select(a, 2);
  a.ammo.pistol = { mag: 0, spare: 0 };
  expect(fireRound(a, 0, false)).toBe("dry");
});

test("reloading tops the magazine up from what's spare", () => {
  const a = newArsenal();
  select(a, 2);
  a.ammo.pistol = { mag: 3, spare: 5 };
  reload(a, 0);
  stepReload(a, 10);
  expect(ammoOf(a, "pistol")).toEqual({ mag: Math.min(weapon("pistol").magazine!, 8), spare: 8 - Math.min(weapon("pistol").magazine!, 8) });
});

test("picking up a gun you have gives you its ammo instead", () => {
  const a = newArsenal();
  const before = ammoOf(a, "pistol")!.spare;
  expect(give(a, "pistol")).toBe(false);
  expect(ammoOf(a, "pistol")!.spare).toBe(before + weapon("pistol").magazine! * 2);
  give(a, "shotgun");
  expect(ammoOf(a, "shotgun")!.mag).toBe(weapon("shotgun").magazine);
});

test("with infinite ammo the magazine never goes down", () => {
  const a = newArsenal();
  select(a, 2);
  const mag = weapon("pistol").magazine!;
  for (let i = 0; i < mag * 3; i++) expect(fireRound(a, i, true)).toBe("fired");
  expect(ammoOf(a, "pistol")!.mag).toBe(mag);
});

test("melee weapons always swing", () => {
  const a = newArsenal();
  expect(fireRound(a, 0, false)).toBe("fired");
});
