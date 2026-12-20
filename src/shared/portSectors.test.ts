import { expect, test } from "vitest";
import { mergeSectors } from "./port";

const sq = (x: number) => [x, 0, x + 5, 0, x + 5, 5, x, 5];

test("the held sectors merged: each kind of solid together (buildings, fences, the rest), decks joined, a road once", () => {
  const road = { id: "1:0", kind: "residential", width: 4, points: [0, 0, 5000, 0] };
  const a = { footprints: [sq(0), sq(10), sq(20)], built: 1, fenced: 1, tops: [6], bottoms: [-Infinity], decks: { road: [0, 0, 1, 0, 5, 5, 2] }, roads: [road], buildings: [{ id: 1 }] };
  const b = { footprints: [sq(4100), sq(4110)], built: 1, fenced: 0, tops: [9], bottoms: [2.5], decks: { road: [4100, 0, 4101, 0, 6, 6, 2], level: [1, 1, 2, 2, 0, 0, 1] }, roads: [road, { ...road, id: "2:0" }], buildings: [{ id: 2 }] };
  const m = mergeSectors([a, b]);
  expect(m.solids.footprints).toEqual([sq(0), sq(4100), sq(10), sq(20), sq(4110)]);
  expect([m.solids.built, m.solids.fenced]).toEqual([2, 1]);
  expect(m.solids.tops).toEqual([6, 9]);
  expect(m.solids.bottoms).toEqual([-Infinity, 2.5]);
  expect(m.decks.road).toEqual([0, 0, 1, 0, 5, 5, 2, 4100, 0, 4101, 0, 6, 6, 2]);
  expect(m.decks.level).toEqual([1, 1, 2, 2, 0, 0, 1]);
  expect(m.roads.map((r) => r.id)).toEqual(["1:0", "2:0"]);
  expect(m.buildings).toEqual([{ id: 1 }, { id: 2 }]);
});

test("a sector's indices built a few footprints at a time: the same as built at once", async () => {
  const { sectorIndexer } = await import("./port");
  const { buildObstacleIndex, buildTopIndex } = await import("../world/obstacles");
  const fp = (x: number, z: number, s: number) => [x, z, x + s, z, x + s, z + s, x, z + s];
  const footprints = Array.from({ length: 23 }, (_, k) => fp((k * 37) % 300, (k * 53) % 260, k % 3 ? 6 : 0.5));
  const built = 9, fenced = 6;
  const tops = Array.from({ length: built }, (_, k) => 5 + k);
  const bottoms = Array.from({ length: built }, (_, k) => (k === 4 ? 3 : -Infinity));
  const h = { footprints, built, fenced, tops, bottoms, decks: {}, roads: [], buildings: [] };
  const job = sectorIndexer(h, 32);
  let steps = 0;
  while (!job.step(4)) steps++;
  expect(steps).toBeGreaterThan(3);
  const norm = (m: Map<string, unknown[]>) => [...m].map(([k, v]) => [k, v.length]).sort();
  const f = footprints;
  expect(norm(job.idx.all.chunks)).toEqual(norm(buildObstacleIndex(f, 32).chunks));
  expect(norm(job.idx.all.fine)).toEqual(norm(buildObstacleIndex(f, 32).fine));
  expect(norm(job.idx.hop.chunks)).toEqual(norm(buildObstacleIndex([...f.slice(0, built), ...f.slice(built + fenced)], 32).chunks));
  expect(norm(job.idx.tops.cells)).toEqual(norm(buildTopIndex(f.slice(0, built), tops, 32).cells));
  expect(norm(job.idx.grounded.chunks)).toEqual(norm(buildObstacleIndex(f.slice(0, built).filter((_, k) => bottoms[k] === -Infinity), 32).chunks));
  expect(job.idx.spans.length).toBe(built);
});
