import { expect, test } from "vitest";
import { newHabit } from "./substances";
import { FREE_EVERY, PRICES, chooseDealers, deal, dealerOffer } from "./dealers";

test("about one pedestrian in thirty is a dealer, the same ones every time", () => {
  const a = chooseDealers(600, 7);
  expect(a.size).toBeGreaterThan(10);
  expect(a.size).toBeLessThan(35);
  expect([...a]).toEqual([...chooseDealers(600, 7)]);
});

test("each dealer always offers the same thing", () => {
  expect(dealerOffer(12)).toBe(dealerOffer(12));
  const offers = new Set(Array.from({ length: 50 }, (_, i) => dealerOffer(i)));
  expect(offers.size).toBeGreaterThan(4);
});

test("with no cash, a dealer gives you one for free", () => {
  const wallet = { cash: 0 };
  const habit = newHabit();
  const book = {};
  const d = deal(wallet, habit, "cocaine", 10, book);
  expect(d.kind).toBe("free");
  expect(habit.stash.cocaine).toBe(1);
  expect(wallet.cash).toBe(0);
});

test("the free one comes once every couple of minutes", () => {
  const wallet = { cash: 0 };
  const habit = newHabit();
  const book = {};
  deal(wallet, habit, "cocaine", 10, book);
  expect(deal(wallet, habit, "cocaine", 20, book).kind).toBe("wait");
  expect(habit.stash.cocaine).toBe(1);
  expect(deal(wallet, habit, "cocaine", 10 + FREE_EVERY, book).kind).toBe("free");
});

test("with enough cash you buy at the dealer's price", () => {
  const wallet = { cash: 100 };
  const habit = newHabit();
  const d = deal(wallet, habit, "lsd", 0, {});
  expect(d).toMatchObject({ kind: "bought", price: PRICES.lsd });
  expect(wallet.cash).toBe(100 - PRICES.lsd);
  expect(habit.stash.lsd).toBe(1);
});

test("with some cash but not enough, there is no deal", () => {
  const wallet = { cash: 1 };
  const habit = newHabit();
  expect(deal(wallet, habit, "cocaine", 0, {}).kind).toBe("short");
  expect(wallet.cash).toBe(1);
  expect(habit.stash.cocaine).toBe(0);
});

test("prices run from cheap cannabis to dear cocaine", () => {
  expect(PRICES.cannabis).toBeLessThan(PRICES.cocaine);
  expect(Object.values(PRICES).every((p) => p > 0)).toBe(true);
});
