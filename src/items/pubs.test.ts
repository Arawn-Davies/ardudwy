import { expect, test } from "vitest";
import { DRINKS, GLASS_CHANCE, PUBS, buyDrink, drunkWobble, newDrunk, planVisit, stepDrunk } from "./pubs";

test("there is a pub or bar wherever OpenStreetMap has one in Harlech, under a made-up name", () => {
  expect(PUBS.length).toBe(4);
  expect(new Set(PUBS.map((p) => p.building)).size).toBe(4);
  for (const p of PUBS) expect(p.name).not.toMatch(/Lion|Queen|Branwen|Byrdir/i);
});

test("the bar serves a range of different drinks, each with a price and its units", () => {
  expect(DRINKS.length).toBeGreaterThanOrEqual(10);
  expect(new Set(DRINKS.map((d) => d.name)).size).toBe(DRINKS.length);
  for (const d of DRINKS) {
    expect(d.price).toBeGreaterThan(0);
    expect(d.units).toBeGreaterThan(0);
  }
});

test("buying a drink takes the money and adds its units; without the money you get nothing", () => {
  const wallet = { cash: 10 };
  const drunk = newDrunk();
  const pint = DRINKS[0];
  expect(buyDrink(wallet, drunk, pint)).toBe("bought");
  expect(wallet.cash).toBeCloseTo(10 - pint.price);
  expect(drunk.units).toBeCloseTo(pint.units);
  wallet.cash = 0;
  expect(buyDrink(wallet, drunk, pint)).toBe("short");
  expect(drunk.units).toBeCloseTo(pint.units);
});

test("drink wears off at a unit an hour of game time, and the more you've had the more the world sways", () => {
  const d = { units: 6 };
  stepDrunk(d, 120); // one game hour
  expect(d.units).toBeCloseTo(5);
  expect(drunkWobble({ units: 1 })).toBe(0);
  expect(drunkWobble({ units: 8 })).toBeGreaterThan(drunkWobble({ units: 4 }));
  expect(drunkWobble({ units: 40 })).toBe(1);
  stepDrunk(d, 1e6);
  expect(d.units).toBe(0);
});

test("on 44% of visits the barman drops a glass, a little while after you come in", () => {
  expect(GLASS_CHANCE).toBe(0.44);
  expect(planVisit(() => 0.43).dropAt).toBeGreaterThan(0);
  expect(planVisit(() => 0.45).dropAt).toBeUndefined();
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  let drops = 0;
  for (let i = 0; i < 10000; i++) if (planVisit(rand).dropAt !== undefined) drops++;
  expect(drops / 10000).toBeCloseTo(0.44, 1);
});
