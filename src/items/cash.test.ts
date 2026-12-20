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

