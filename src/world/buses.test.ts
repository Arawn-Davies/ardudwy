import { expect, test } from "vitest";
import { busesDue } from "./busService";

test("the regular bus: one each way every hour, 07:15 and 07:45 to 21:15 and 21:45", () => {
  const day = busesDue(1, 0, 24 * 60);
  expect(day.filter((b) => b.dir === 1)).toHaveLength(15);
  expect(day.filter((b) => b.dir === -1)).toHaveLength(15);
  expect(busesDue(1, 7 * 60 + 15, 7 * 60 + 16)).toEqual([{ id: "bus:1:1:435", dir: 1 }]);
  expect(busesDue(1, 6 * 60, 7 * 60)).toEqual([]);
});

test("each bus sent once: the windows the game asks for don't overlap", () => {
  const seen = new Set<string>();
  for (let m = 0; m < 24 * 60; m += 0.7) for (const b of busesDue(2, m, m + 0.7)) {
    expect(seen.has(b.id)).toBe(false);
    seen.add(b.id);
  }
  expect(seen.size).toBe(30);
});
