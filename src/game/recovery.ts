import { region } from "../region/active";

/**
 * Getting your car back after it's written off: pay to have it repaired and
 * delivered to you, or pay less for the repair and collect it yourself from
 * the beach car park.
 */

export const DELIVER_COST = 30;
export const COLLECT_COST = 10;

/** Where a lost car is brought to (the region's car pound; where a new game starts if it names none), world metres. */
export const CAR_POUND = region().carPound ?? { x: region().start.x, z: region().start.z, heading: 0 };

/** What the garage offers, given what you've got. */
export function recoveryLines(cash: number): string[] {
  return [
    `"That's a write-off. We can sort it." (you have £${cash % 1 ? cash.toFixed(2) : cash})`,
    `1. Repaired and delivered to you: £${DELIVER_COST}`,
    `2. Repaired; collect it yourself from the beach car park: £${COLLECT_COST}`,
    "3. Never mind",
  ];
}

/** Pay for a recovery: where the car ends up, or how much you're short. */
export function recover(
  how: "deliver" | "collect",
  wallet: { cash: number },
): { ok: true; where: "here" | "car park" } | { ok: false; short: number } {
  const cost = how === "deliver" ? DELIVER_COST : COLLECT_COST;
  if (wallet.cash < cost) return { ok: false, short: Math.round((cost - wallet.cash) * 100) / 100 };
  wallet.cash = Math.round((wallet.cash - cost) * 100) / 100;
  return { ok: true, where: how === "deliver" ? "here" : "car park" };
}
