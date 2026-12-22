/**
 * The tiles' extent, in tiles: their least and greatest tx and tz. A loop, not Math.min(...txs): spread over a
 * whole region's tiles (139,025 in the six counties) that overflows the call stack.
 */
export function tileExtent(tiles: readonly { tx: number; tz: number }[]): { tx0: number; tx1: number; tz0: number; tz1: number } {
  let tx0 = Infinity, tx1 = -Infinity, tz0 = Infinity, tz1 = -Infinity;
  for (const t of tiles) {
    if (t.tx < tx0) tx0 = t.tx;
    if (t.tx > tx1) tx1 = t.tx;
    if (t.tz < tz0) tz0 = t.tz;
    if (t.tz > tz1) tz1 = t.tz;
  }
  return { tx0, tx1, tz0, tz1 };
}
