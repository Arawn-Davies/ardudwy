import { expect, test } from "vitest";
import { SectorSet, sectorsWanted } from "./sectors";

const SIZE = 4096;
// a strip of sectors along x: (0..9, 0)
const LIST: [number, number][] = Array.from({ length: 10 }, (_, i) => [i, 0]);

test("the sectors wanted: those whose square comes within the radius", () => {
  expect(sectorsWanted(SIZE / 2, SIZE / 2, 100, SIZE, LIST)).toEqual([[0, 0]]);
  // near the edge with the next: both
  expect(sectorsWanted(SIZE - 50, SIZE / 2, 100, SIZE, LIST)).toEqual([[0, 0], [1, 0]]);
  // a sector not in the world's list is never wanted
  expect(sectorsWanted(SIZE / 2, -SIZE / 2, 100, SIZE, LIST)).toEqual([]);
});

test("walking along, each sector is fetched once and dropped once, not again and again at an edge", () => {
  const set = new SectorSet(SIZE, LIST, 2000);
  const fetched: string[] = [], dropped: string[] = [];
  for (let x = 0; x <= 10 * SIZE; x += 100) {
    // back and forth over each step: a dither that mustn't thrash
    for (const xx of [x, x - 60, x]) {
      const { fetch, drop } = set.update(xx, SIZE / 2);
      fetched.push(...fetch.map((s) => s.join("_")));
      dropped.push(...drop.map((s) => s.join("_")));
    }
  }
  expect(new Set(fetched).size).toBe(fetched.length);
  expect(new Set(dropped).size).toBe(dropped.length);
  expect(fetched).toEqual(LIST.map((s) => s.join("_")));
  // all but the last few, dropped once well behind
  expect(dropped.length).toBeGreaterThan(5);
});

test("a teleport fetches what's round the new place and drops what's round the old", () => {
  const set = new SectorSet(SIZE, LIST, 1000);
  set.update(SIZE / 2, SIZE / 2);
  const { fetch, drop } = set.update(8.5 * SIZE, SIZE / 2);
  expect(fetch).toEqual([[8, 0]]);
  expect(drop).toEqual([[0, 0]]);
  expect(set.loaded().map((s) => s.join("_"))).toEqual(["8_0"]);
});

test("the far ground coarser with distance: 16 m near, 32 m, then 64 m; changed only clearly past a band's edge", async () => {
  const { farStride } = await import("./sectors");
  expect([1000, 5000, 7000, 11000, 13000, 19000].map((d) => farStride(d))).toEqual([1, 1, 2, 2, 4, 4]);
  // (no flicker at an edge: a sector held at 1 stays 1 until well past 6 km, and back the same)
  expect(farStride(6200, 1)).toBe(1);
  expect(farStride(6600, 1)).toBe(2);
  expect(farStride(5800, 2)).toBe(2);
  expect(farStride(5400, 2)).toBe(1);
});

test("the 4 m ground: in full in the sectors near you, every other sample (8 m) further off; no flicker at the edge", async () => {
  const { groundStride } = await import("./sectors");
  expect([0, 2000, 2600, 3100, 6000].map((d) => groundStride(d))).toEqual([1, 1, 1, 2, 2]);
  expect(groundStride(3200, 1)).toBe(1);
  expect(groundStride(3600, 1)).toBe(2);
  expect(groundStride(2600, 2)).toBe(2);
  expect(groundStride(2200, 2)).toBe(1);
});

test("the sector you're in is read first, then the nearest", () => {
  const { fetch } = new SectorSet(SIZE, LIST, SIZE * 2).update(SIZE * 5.2, SIZE / 2);
  expect(fetch[0]).toEqual([5, 0]);
  expect(fetch.map(([x]) => x)).toEqual([5, 4, 6, 3, 7]);
});

test("held less far round you at less than the full reach, and the rest fetched when it's put back", () => {
  const set = new SectorSet(SIZE, LIST, 2 * SIZE);
  set.reach = 0.2;
  const at = [4.5 * SIZE, SIZE / 2] as const;
  expect(set.update(...at).fetch.map((s) => s[0])).toEqual([4]);
  set.reach = 1;
  expect(set.update(...at).fetch.map((s) => s[0]).sort()).toEqual([2, 3, 5, 6]);
});
