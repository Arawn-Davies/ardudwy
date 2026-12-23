import { expect, test } from "vitest";
import { around, spatialCells } from "./spatialCells";

test("a query spanning cells keeps source order, includes broad shapes and deduplicates", () => {
  const cells = spatialCells<ReturnType<typeof around>>(64, (a) => a);
  const far = Array.from({ length: 80 }, (_, i) => around(1000 + i, 900, 1));
  const close = [around(0, 0, 1), around(0, 0, 10000), around(-64, -64, 3)];
  const list = [...far, ...close];
  expect(cells(list, -30, -30, 40)).toEqual(close);
  expect(cells(list, -65, -65)).toEqual(close.slice(1));
  expect(cells([...far], -65, -65)).toEqual([]);
});

test("local results include every intersecting box, including cell boundaries", () => {
  const cells = spatialCells<ReturnType<typeof around>>(128, (a) => a);
  const list = Array.from({ length: 500 }, (_, i) => around(i * 3 - 750, (i * 31) % 400, 15));
  for (let x = -768; x <= 768; x += 32) {
    const candidates = cells(list, x, 128);
    expect(candidates.filter((b) => b.x0 <= x && x <= b.x1 && b.z0 <= 128 && 128 <= b.z1))
      .toEqual(list.filter((b) => b.x0 <= x && x <= b.x1 && b.z0 <= 128 && 128 <= b.z1));
  }
});
