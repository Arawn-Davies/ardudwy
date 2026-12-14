import { draw } from "../npc/pedestrians";

/** Pounds in your pocket at the start of a new game. */
export const STARTING_CASH = 100;

export type CashDrop = { x: number; z: number; amount: number; taken: boolean };

/** Someone knocked out at (x, z) drops £5 to £40, chosen by `seed`. Returns the list with it added. */
export function dropCash(drops: CashDrop[], x: number, z: number, seed: number): CashDrop[] {
  const [r] = draw(seed);
  drops.push({ x, z, amount: 5 + Math.floor(r * 36), taken: false });
  return drops;
}

/** Pick up all cash within `reach` of (x, z) into `wallet`; returns how much. */
export function pickUpCash(drops: CashDrop[], wallet: { cash: number }, x: number, z: number, reach: number): number {
  let got = 0;
  for (const d of drops) {
    if (!d.taken && Math.hypot(d.x - x, d.z - z) <= reach) {
      d.taken = true;
      got += d.amount;
    }
  }
  wallet.cash += got;
  return got;
}

/** `count` lots of money lying on the streets, £1 to £100, mostly a few pounds, now and then a fistful; the same for `seed`. */
export function scatterCash(graph: { streets: number[]; x(n: number): number; z(n: number): number }, count: number, seed: number): CashDrop[] {
  const out: CashDrop[] = [];
  if (!graph.streets.length) return out;
  let s = seed | 0;
  let r: number;
  for (let k = 0; k < count; k++) {
    [r, s] = draw(s);
    const n = graph.streets[Math.floor(r * graph.streets.length)];
    [r, s] = draw(s);
    out.push({ x: graph.x(n) + 0.6, z: graph.z(n) + 0.6, amount: Math.max(1, Math.min(100, Math.round(1 + 99 * r ** 3))), taken: false });
  }
  return out;
}
