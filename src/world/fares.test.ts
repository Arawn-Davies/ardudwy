import { expect, test } from "vitest";
import { BUS_FARE, SKIP_FARE, TRAIN_FARE, pay } from "./fares";

test("a ticket is £20 on the train and the bus; skipping the ride, £100", () => {
  expect([TRAIN_FARE, BUS_FARE, SKIP_FARE]).toEqual([20, 20, 100]);
});

test("paying takes it from the wallet if there's enough, and nothing if not", () => {
  const w = { cash: 120.5 };
  expect(pay(w, SKIP_FARE)).toBe(true);
  expect(w.cash).toBe(20.5);
  expect(pay(w, SKIP_FARE)).toBe(false);
  expect(w.cash).toBe(20.5);
  expect(pay(w, TRAIN_FARE)).toBe(true);
  expect(w.cash).toBe(0.5);
});
