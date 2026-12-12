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

// --- dealers keep to street corners ---
import { CORNER_APART, dealerCorners } from "./dealers";
import type { WalkGraph } from "../npc/pedestrians";

/** A grid of streets 60 m apart, 6 by 6 junctions. */
function grid(): WalkGraph {
  const n = 6;
  const id = (i: number, j: number) => i * n + j;
  const adj: number[][] = Array.from({ length: n * n }, () => []);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      if (i + 1 < n) adj[id(i, j)].push(id(i + 1, j)), adj[id(i + 1, j)].push(id(i, j));
      if (j + 1 < n) adj[id(i, j)].push(id(i, j + 1)), adj[id(i, j + 1)].push(id(i, j));
    }
  return {
    count: n * n,
    find: () => undefined,
    neighbours: (k) => adj[k],
    x: (k) => Math.floor(k / n) * 60,
    z: (k) => (k % n) * 60,
    streets: Array.from({ length: n * n }, (_, k) => k),
    side: () => 0,
  };
}

test("dealers get street corners: junctions, well apart, the same ones every time", () => {
  const g = grid();
  const corners = dealerCorners(g, 5, 31);
  expect(corners).toHaveLength(5);
  expect(dealerCorners(g, 5, 31)).toEqual(corners);
  for (const c of corners) expect(g.neighbours(c.node).length).toBeGreaterThanOrEqual(3);
  for (const a of corners)
    for (const b of corners) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(CORNER_APART - 10);
});

test("a dealer stands a few metres off the middle of the junction, facing into it", () => {
  const g = grid();
  for (const c of dealerCorners(g, 5, 31)) {
    const d = Math.hypot(c.x - g.x(c.node), c.z - g.z(c.node));
    expect(d).toBeGreaterThan(2);
    expect(d).toBeLessThan(5);
    // facing the junction: heading 0 is north (-z), positive turns left
    const fx = -Math.sin(c.heading);
    const fz = -Math.cos(c.heading);
    expect(fx * (g.x(c.node) - c.x) + fz * (g.z(c.node) - c.z)).toBeGreaterThan(0);
  }
});

test("with fewer corners than dealers, the rest share corners rather than go without", () => {
  expect(dealerCorners(grid(), 40, 31)).toHaveLength(40);
});
