import { type WalkGraph, draw } from "../npc/pedestrians";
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

/** Metres kept between the corners dealers work. */
export const CORNER_APART = 110;
const STAND_OFF = 3.2; // metres from the middle of the junction

/**
 * Street corners for `count` dealers: junctions of three or more ways in
 * town, at least CORNER_APART apart, chosen by `seed`. Each dealer stands a
 * little off the junction, on the side away from the ways that meet there,
 * facing into it. With more dealers than corners, corners are shared.
 */
export function dealerCorners(graph: WalkGraph, count: number, seed: number): { node: number; x: number; z: number; heading: number }[] {
  const junctions = graph.streets.filter((n) => graph.neighbours(n).length >= 3);
  // shuffle them the same way every time
  let s = seed | 0;
  let r: number;
  const order = junctions.slice();
  for (let i = order.length - 1; i > 0; i--) {
    [r, s] = draw(s);
    const j = Math.floor(r * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const chosen: number[] = [];
  for (const n of order) {
    if (chosen.length >= count) break;
    if (chosen.every((m) => Math.hypot(graph.x(m) - graph.x(n), graph.z(m) - graph.z(n)) >= CORNER_APART)) chosen.push(n);
  }
  if (chosen.length === 0) return [];
  return Array.from({ length: count }, (_, k) => {
    const node = chosen[k % chosen.length];
    const share = Math.floor(k / chosen.length); // a second dealer on a corner stands round from the first
    const x0 = graph.x(node);
    const z0 = graph.z(node);
    let ax = 0;
    let az = 0;
    for (const m of graph.neighbours(node)) {
      const dx = graph.x(m) - x0;
      const dz = graph.z(m) - z0;
      const d = Math.hypot(dx, dz) || 1;
      ax += dx / d;
      az += dz / d;
    }
    let away = Math.atan2(-ax, -az); // the side with fewest ways coming in
    if (Math.hypot(ax, az) < 1e-6) away = Math.PI / 4; // a crossroads: stand on a corner
    away += share * (Math.PI / 2);
    const x = x0 + Math.sin(away) * STAND_OFF;
    const z = z0 + Math.cos(away) * STAND_OFF;
    // heading 0 faces north (-z), positive turns left: face back towards the junction
    const heading = Math.atan2(-(x0 - x), -(z0 - z));
    return { node, x, z, heading };
  });
}
