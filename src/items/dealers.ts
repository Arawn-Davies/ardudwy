import { draw } from "../npc/pedestrians";
import { type Habit, SUBSTANCE_IDS, type SubstanceId } from "./substances";

/** Street prices, pounds. */
export const PRICES: Record<SubstanceId, number> = {
  cannabis: 10,
  cocaine: 50,
  speed: 15,
  mdma: 15,
  ketamine: 25,
  heroin: 30,
  lsd: 20,
  mushrooms: 15,
};

const DEALER_SHARE = 1 / 30;
/** Seconds between free samples from the same dealer. */
export const FREE_EVERY = 120;

/** Which of `count` pedestrians deal; the same seed picks the same ones. */
export function chooseDealers(count: number, seed: number): Set<number> {
  const out = new Set<number>();
  let s = seed | 0;
  let r: number;
  for (let i = 0; i < count; i++) {
    [r, s] = draw(s);
    if (r < DEALER_SHARE) out.add(i);
  }
  return out;
}

/** What dealer `i` sells. */
export function dealerOffer(i: number): SubstanceId {
  const [r] = draw(i * 7919 + 13);
  return SUBSTANCE_IDS[Math.floor(r * SUBSTANCE_IDS.length)];
}

export type Deal = { kind: "free" | "bought" | "short" | "wait"; id: SubstanceId; price: number };

/**
 * Deal with a dealer selling `offer` at time `now` (seconds). With no cash at
 * all you get one free, once every FREE_EVERY seconds per dealer (`book`
 * remembers when); with enough cash you buy one; otherwise no deal.
 */
export function deal(
  wallet: { cash: number },
  habit: Habit,
  offer: SubstanceId,
  now: number,
  book: { freeAt?: number },
): Deal {
  const price = PRICES[offer];
  if (wallet.cash <= 0) {
    if (book.freeAt !== undefined && now < book.freeAt) return { kind: "wait", id: offer, price };
    book.freeAt = now + FREE_EVERY;
    habit.stash[offer] += 1;
    return { kind: "free", id: offer, price };
  }
  if (wallet.cash < price) return { kind: "short", id: offer, price };
  wallet.cash -= price;
  habit.stash[offer] += 1;
  return { kind: "bought", id: offer, price };
}
