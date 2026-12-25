import { expect, test } from "vitest";
import type { WorldManifest } from "../../../src/world/manifest";
import { blockAt, blocksOf, cutToBlock, runs } from "./bakeBlocks";

const square = (x0: number, z0: number, w: number, h: number) =>
  Array.from({ length: w * h }, (_, k) => ({ tx: x0 + (k % w), tz: z0 + Math.floor(k / w), file: "" }));
const world = (tiles: ReturnType<typeof square>): WorldManifest => ({
  version: 1, origin: { e: 0, n: 0 }, tileSize: 256, samples: 257, height: { scale: 1, offset: 0 }, tiles, attribution: [], structures: [],
  backdrop: { file: "", samples: 2, spacing: 1 },
  sectors: { size: 4096, layers: [], list: [...new Set(tiles.map((t) => `${Math.floor(t.tx / 16)}_${Math.floor(t.tz / 16)}`))].map((k) => k.split("_").map(Number) as [number, number]) },
});

test("the blocks are the 64-tile squares with a tile on them, below nought too", () => {
  expect(blocksOf(square(-1, 63, 2, 2))).toEqual(["-1_0", "0_0", "-1_1", "0_1"]);
});

test("a tile's block bakes what stands on it; just off the map, the block beside it; far off, none", () => {
  const at = blockAt(["0_0", "1_0"]);
  expect(at(63, 10)).toBe("0_0");
  expect(at(64, 10)).toBe("1_0");
  expect(at(10, -1)).toBe("0_0");
  expect(at(100, 64)).toBe("1_0");
  expect(at(10, 300)).toBeUndefined();
});

test("every tile is one block's, and each block holds its own and a sector all round", () => {
  const m = world(square(-70, -20, 200, 120));
  const blocks = blocksOf(m.tiles);
  const at = blockAt(blocks);
  expect(m.tiles.every((t) => blocks.includes(at(t.tx, t.tz)!))).toBe(true);
  const { manifest: cut, places } = cutToBlock(m, "0_0");
  expect(cut.tiles).toHaveLength(96 * 96);
  expect(cut.tiles.map((t) => t.tx).reduce((a, b) => Math.min(a, b))).toBe(-16);
  expect(cut.tiles.map((t) => t.tx).reduce((a, b) => Math.max(a, b))).toBe(79);
  expect(cut.sectors!.list.every(([sx, sz]) => sx >= -1 && sx <= 4 && sz >= -1 && sz <= 4)).toBe(true);
  // (every sector over a tile held is held)
  const sectors = new Set(cut.sectors!.list.map((s) => s.join("_")));
  expect(cut.tiles.every((t) => sectors.has(`${Math.floor(t.tx / 16)}_${Math.floor(t.tz / 16)}`))).toBe(true);
  expect(places.every((k, i) => m.tiles[k] === cut.tiles[i])).toBe(true);
});

test("places as runs of neighbours", () => {
  expect(runs([3, 4, 5, 9, 11, 12])).toEqual([[3, 3], [9, 1], [11, 2]]);
  expect(runs([])).toEqual([]);
});
