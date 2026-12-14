import { expect, test } from "vitest";
import { fogAmount, fogModel } from "./fog";

test("a clear day: 2% contrast left at 30 km over the sea", () => {
  const m = fogModel(0.000032);
  expect(fogAmount(m, 30000, 0, 0)).toBeCloseTo(0.98, 2);
});

test("haze thins with height: a summit looks clearer than the sea at the same distance", () => {
  const m = fogModel(0.000032);
  expect(fogAmount(m, 10000, 50, 750)).toBeLessThan(fogAmount(m, 10000, 50, 0));
});

test("real fog lies low: down in it you lose things at a few hundred metres, above it you see far", () => {
  const m = fogModel(0.0012);
  expect(fogAmount(m, 800, 5, 5)).toBeGreaterThan(0.9);
  expect(fogAmount(m, 3000, 600, 600)).toBeLessThan(0.1);
});

test("the night closes in", () => {
  expect(fogModel(0.000032, 1).beta).toBeGreaterThan(fogModel(0.000032, 0).beta);
});
