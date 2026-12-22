import { expect, test } from "vitest";
import { tileExtent } from "./tileExtent";

test("the tiles' extent, in tiles, from their least to their greatest tx and tz", () => {
  expect(tileExtent([{ tx: 2, tz: -1 }, { tx: -3, tz: 4 }, { tx: 0, tz: 0 }])).toEqual({ tx0: -3, tx1: 2, tz0: -1, tz1: 4 });
});

test("a whole region's worth of tiles (139,025 in the six counties) doesn't overflow the stack", () => {
  // (Math.min(...txs) over them all threw "Maximum call stack size exceeded": the game wouldn't load)
  const tiles = Array.from({ length: 300_000 }, (_, k) => ({ tx: (k % 600) - 300, tz: Math.floor(k / 600) - 100 }));
  expect(tileExtent(tiles)).toEqual({ tx0: -300, tx1: 299, tz0: -100, tz1: 399 });
});
