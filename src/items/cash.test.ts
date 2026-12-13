import { expect, test } from "vitest";
import { dropCash, pickUpCash } from "./cash";

test("someone knocked out drops a little cash where they fall", () => {
  const drops = dropCash([], 10, -4, 3);
  expect(drops).toHaveLength(1);
  expect(drops[0].amount).toBeGreaterThanOrEqual(5);
  expect(drops[0].amount).toBeLessThanOrEqual(40);
  expect([drops[0].x, drops[0].z]).toEqual([10, -4]);
});

test("walking over cash picks it up, once", () => {
  const drops = dropCash([], 10, -4, 3);
  const wallet = { cash: 0 };
  expect(pickUpCash(drops, wallet, 30, 0, 1)).toBe(0);
  const got = pickUpCash(drops, wallet, 10.4, -4, 1);
  expect(got).toBe(drops[0].amount);
  expect(wallet.cash).toBe(got);
  expect(pickUpCash(drops, wallet, 10.4, -4, 1)).toBe(0);
});

// --- money lying about ---
import { scatterCash } from "./cash";

const streets = {
  count: 500,
  streets: Array.from({ length: 500 }, (_, i) => i),
  find: () => undefined,
  neighbours: () => [1],
  x: (n: number) => n * 3,
  z: (n: number) => n * 2,
  side: () => 0,
};

test("cash lies about the streets in amounts up to £100, mostly small, now and then a lot", () => {
  const cash = scatterCash(streets, 400, 3);
  expect(cash).toHaveLength(400);
  expect(scatterCash(streets, 400, 3)).toEqual(cash);
  for (const c of cash) {
    expect(Number.isInteger(c.amount)).toBe(true);
    expect(c.amount).toBeGreaterThanOrEqual(1);
    expect(c.amount).toBeLessThanOrEqual(100);
    expect(c.taken).toBe(false);
  }
  const small = cash.filter((c) => c.amount <= 20).length;
  expect(small / cash.length).toBeGreaterThan(0.5);
  expect(cash.some((c) => c.amount >= 60)).toBe(true);
});
