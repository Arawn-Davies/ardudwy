import { expect, test } from "vitest";
import { WEAPONS, canFire, newArsenal, pull, select } from "./weapons";

test("there are fists and a pistol, and fists are short range", () => {
  expect(WEAPONS.map((w) => w.id)).toEqual(["fists", "pistol"]);
  const fists = WEAPONS[0];
  const pistol = WEAPONS[1];
  expect(fists.range).toBeLessThan(2);
  expect(pistol.range).toBeGreaterThan(40);
  expect(pistol.loud).toBe(true);
  expect(fists.loud).toBe(false);
});

test("you start with fists and switch weapons by number", () => {
  const a = newArsenal();
  expect(a.current.id).toBe("fists");
  select(a, 2);
  expect(a.current.id).toBe("pistol");
  select(a, 9); // no such weapon: no change
  expect(a.current.id).toBe("pistol");
});

test("a weapon cannot be used again until it is ready", () => {
  const a = newArsenal();
  select(a, 2);
  expect(canFire(a, 10)).toBe(true);
  pull(a, 10);
  expect(canFire(a, 10 + a.current.cooldown / 2)).toBe(false);
  expect(canFire(a, 10 + a.current.cooldown)).toBe(true);
});
