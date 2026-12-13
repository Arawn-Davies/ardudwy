import { expect, test } from "vitest";
import { BEACH_CAR_PARK, COLLECT_COST, DELIVER_COST, recover, recoveryLines } from "./recovery";

test("a write-off can be repaired and delivered for £30, or repaired and collected from the beach car park for £10", () => {
  expect(DELIVER_COST).toBe(30);
  expect(COLLECT_COST).toBe(10);
  const lines = recoveryLines(50);
  expect(lines.join(" ")).toMatch(/£30/);
  expect(lines.join(" ")).toMatch(/£10/);
  expect(lines.join(" ")).toMatch(/beach car park/i);
});

test("delivery takes £30 and brings it to you", () => {
  const wallet = { cash: 45 };
  expect(recover("deliver", wallet)).toEqual({ ok: true, where: "here" });
  expect(wallet.cash).toBe(15);
});

test("collecting takes £10 and leaves it at the beach car park", () => {
  const wallet = { cash: 12 };
  expect(recover("collect", wallet)).toEqual({ ok: true, where: "car park" });
  expect(wallet.cash).toBe(2);
});

test("without the money, nothing happens and you're told how much it is", () => {
  const wallet = { cash: 25 };
  const r = recover("deliver", wallet);
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.short).toBe(5);
  expect(wallet.cash).toBe(25);
  expect(recover("collect", { cash: 9 }).ok).toBe(false);
});

test("the beach car park is where OpenStreetMap has it, by the dunes west of the town", () => {
  expect(BEACH_CAR_PARK.x).toBeLessThan(-500);
  expect(BEACH_CAR_PARK.z).toBeLessThan(-300);
});
