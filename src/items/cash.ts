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

