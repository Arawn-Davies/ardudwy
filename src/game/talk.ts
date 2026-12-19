import { PRICES, deal, dealerOffer } from "../items/dealers";
import { type Habit, substance } from "../items/substances";
import { type Actor, alarm } from "../npc/behaviour";
import { type Mind, type Tree, treeFor } from "../npc/dialogue";
import { type WalkGraph, pedestrianPose } from "../npc/pedestrians";
import type { Character } from "../region/api";
import { characterAttacks } from "../region/characters";

/** Metres within which you can talk to someone in the street. */
export const TALK_REACH = 2.5;

/** What talking to people in the street works with. */
export type StreetTalk = {
  people: Actor[];
  graph: WalkGraph;
  dealers: Set<number>;
  corners: Map<number, { x: number; z: number; heading: number }>;
  wallet: { cash: number };
  habit: Habit;
  combat: { offend(n: number): void; view(): { wanted: number } };
  say: (text: string) => void;
  mind: () => Mind;
  now: () => number; // seconds
  /** Each dealer's book (when they last gave one free), shared with buying straight from them. */
  books: Map<number, { freeAt?: number }>;
  /** Which people are the region's named characters (by their place in `people`), if they're about. */
  named?: Map<number, Character>;
  /** The dice (a named character's way with you); Math.random if not given. */
  rand?: () => number;
};

/**
 * Talk to whoever's nearest (x, z) in the street: a local, a dealer (who sells) or the police. Returns
 * the conversation (who, and their tree from the start), or undefined if there's nobody to talk to (and
 * says why). They stop and face you. Shared by the web game and the native ports.
 */
export function startStreetTalk(d: StreetTalk, x: number, z: number): { who: number; tree: Tree; node: string } | undefined {
  let who: number | undefined;
  let best = TALK_REACH;
  d.people.forEach((p, i) => {
    if (p.down) return;
    const at = pedestrianPose(p, d.graph);
    const dist = Math.hypot(at.x - x, at.z - z);
    if (dist < best) {
      best = dist;
      who = i;
    }
  });
  if (who === undefined) {
    d.say("There's nobody close enough to talk to.");
    return undefined;
  }
  const p = d.people[who];
  if (p.mood && !p.police) {
    const c = d.named?.get(who);
    d.say(c ? `${c.name}'s in no mood to chat.` : "They're in no mood to chat.");
    return undefined;
  }
  const at = pedestrianPose(p, d.graph);
  // a named character: no conversation, just their way with you (Dewi's: a couple of bags, or he goes for you)
  const named = d.named?.get(who);
  if (named) {
    const out = named.talk(d.rand ?? Math.random);
    if (out.kind === "gift") d.habit.stash[out.id] += out.count;
    else characterAttacks(named, p, at);
    d.say(out.say);
    return undefined;
  }
  const kind = p.police ? "police" : d.dealers.has(who) ? "dealer" : "local";
  const offer = dealerOffer(who);
  if (!p.police) p.free = { x: at.x, z: at.z, heading: Math.atan2(-(x - at.x), -(z - at.z)) }; // they stop and face you
  return { who, node: "start", tree: treeFor(kind, who, { offer: substance(offer).name, price: PRICES[offer], mind: d.mind() }) };
}

/** The talk with person `who` is over: a dealer goes back to watching their corner, anyone else walks on. */
export function endStreetTalk(d: StreetTalk, who: number): void {
  const corner = d.corners.get(who);
  const p = d.people[who];
  if (corner && p) p.free = { ...corner };
  else if (!p?.police) delete p?.free; // (an officer is never on the paths: he keeps his place, or stepPolice has nothing to move)
}

/** What a choice in the street does: beg, insult, buy from a dealer, ask whether you're wanted. */
export function streetAct(d: StreetTalk, who: number, action: string): void {
  const p = d.people[who];
  if (action === "beg") {
    if (Math.random() < 0.3) {
      const n = 1 + Math.floor(Math.random() * 5);
      d.wallet.cash += n;
      d.say(`"Here, have £${n}."`);
    } else d.say(`"${["Get a job.", "Sorry, I've got nothing on me.", "Not today, love."][Math.floor(Math.random() * 3)]}"`);
  } else if (action === "insult") {
    if (p.police) {
      d.combat.offend(1);
      d.say(`"Right. You're coming with me."`);
    } else alarm([p], d.graph, pedestrianPose(p, d.graph).x, pedestrianPose(p, d.graph).z, 5, Math.random);
  } else if (action === "buy") {
    const offer = dealerOffer(who);
    const book = d.books.get(who) ?? {};
    d.books.set(who, book);
    const r = deal(d.wallet, d.habit, offer, d.now(), book);
    const name = substance(offer).name;
    d.say(
      r.kind === "free" ? `"Have that one on me."` : r.kind === "bought" ? `You buy ${name.toLowerCase()} for £${r.price}.` : r.kind === "short" ? `"That's £${r.price}. Come back when you've got it."` : `"Come back when you've got some cash."`,
    );
  } else if (action === "wanted") {
    d.say(d.combat.view().wanted === 0 ? `"Not that I know of. Mind how you go."` : `"You're in a lot of trouble, sunshine."`);
  }
}

/** Metres within which you can buy straight from a dealer. */
export const DEALER_REACH = 1.8;

/** The dealer nearest (x, z), within reach and on their feet, if any. */
export function nearestDealer(d: StreetTalk, x: number, z: number): number | undefined {
  let best: number | undefined;
  let bestD = DEALER_REACH;
  for (const i of d.dealers) {
    const p = d.people[i];
    if (!p || p.down) continue;
    const at = pedestrianPose(p, d.graph);
    const dist = Math.hypot(at.x - x, at.z - z);
    if (dist <= bestD) {
      best = i;
      bestD = dist;
    }
  }
  return best;
}

/** Buy straight from dealer `who` (the use button next to them): their one offer, the first free. */
export function buyFromDealer(d: StreetTalk, who: number): void {
  const offer = dealerOffer(who);
  const book = d.books.get(who) ?? {};
  d.books.set(who, book);
  const r = deal(d.wallet, d.habit, offer, d.now(), book);
  const name = substance(offer).name;
  if (r.kind === "free") d.say(`The dealer slips you some ${name.toLowerCase()}. "First one's on me."`);
  else if (r.kind === "bought") d.say(`You buy ${name.toLowerCase()} for £${r.price}.`);
  else if (r.kind === "short") d.say(`${name} is £${r.price}. You have £${d.wallet.cash.toFixed(2)}.`);
  else d.say(`"Come back when you've got some cash."`);
}
