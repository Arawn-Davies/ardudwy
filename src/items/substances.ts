/**
 * Substances you can carry and take, by their real names, each with
 * stylised game effects of its kind: how fast you move, how much damage you
 * take, how fast you heal, how steady your aim is, and how the world looks.
 * Many wear off into a come-down. Doubling up or mixing costs health.
 */

export type SubstanceId = "cannabis" | "cocaine" | "speed" | "mdma" | "ketamine" | "heroin" | "lsd" | "mushrooms";
type Kind = "cannabis" | "stimulant" | "empathogen" | "dissociative" | "opioid" | "psychedelic";

export type Substance = {
  id: SubstanceId;
  name: string;
  kind: Kind;
  /** Seconds it lasts. */
  lasts: number;
  /** Seconds of come-down or withdrawal after it, if any. */
  comedown: number;
};

export const SUBSTANCES: Substance[] = [
  { id: "cannabis", name: "Cannabis", kind: "cannabis", lasts: 60, comedown: 0 },
  { id: "cocaine", name: "Cocaine", kind: "stimulant", lasts: 30, comedown: 20 },
  { id: "speed", name: "Speed", kind: "stimulant", lasts: 60, comedown: 30 },
  { id: "mdma", name: "MDMA", kind: "empathogen", lasts: 60, comedown: 30 },
  { id: "ketamine", name: "Ketamine", kind: "dissociative", lasts: 30, comedown: 0 },
  { id: "heroin", name: "Heroin", kind: "opioid", lasts: 45, comedown: 40 },
  { id: "lsd", name: "LSD", kind: "psychedelic", lasts: 90, comedown: 0 },
  { id: "mushrooms", name: "Magic mushrooms", kind: "psychedelic", lasts: 60, comedown: 0 },
];

export const SUBSTANCE_IDS = SUBSTANCES.map((s) => s.id);

const EXTRA_DOSE_HARM = 15; // health lost for a dose on top of one still working
const MIXING_HARM = 10; // health lost for taking one while another is working

// How much each kind costs your sanity to take, and drains it per second while working.
const SANITY_COST: Record<Kind, number> = {
  cannabis: 5, stimulant: 10, empathogen: 10, dissociative: 15, opioid: 8, psychedelic: 20,
};
const DOUBLING_SANITY = 10; // extra for doubling up or mixing
const DRAIN = 0.2; // per second while anything is working
const COMEDOWN_DRAIN = 0.3; // per second while coming down
const RECOVERY = 0.5; // per second while sober
const SHAKY = 40; // below this, sanity starts to show

export function sanityCost(id: SubstanceId): number {
  return SANITY_COST[substance(id).kind];
}

export type Habit = {
  stash: Record<SubstanceId, number>;
  /** 0 to 100. */
  sanity: number;
  /** Set when sanity has run out, for the game to act on and then clear. */
  breakdown: boolean;
  active: { id: SubstanceId; left: number; down: boolean }[];
  /** Health owed from doubling up or mixing, for the game to take and then clear. */
  harm: number;
  /** Seconds since starting, for effects that change over time. */
  clock: number;
};

export function newHabit(): Habit {
  const stash = Object.fromEntries(SUBSTANCE_IDS.map((id) => [id, 0])) as Record<SubstanceId, number>;
  return { stash, active: [], harm: 0, clock: 0, sanity: 100, breakdown: false };
}

export const substance = (id: SubstanceId) => SUBSTANCES.find((s) => s.id === id)!;

/** Take one, if you have it. Returns whether you did. */
export function take(h: Habit, id: SubstanceId): boolean {
  if (h.stash[id] <= 0) return false;
  h.stash[id] -= 1;
  const s = substance(id);
  const same = h.active.find((a) => a.id === id && !a.down);
  h.sanity = Math.max(0, h.sanity - SANITY_COST[s.kind]);
  if (same) {
    same.left += s.lasts * 0.6;
    h.harm += EXTRA_DOSE_HARM;
    h.sanity = Math.max(0, h.sanity - DOUBLING_SANITY);
    return true;
  }
  if (h.active.some((a) => !a.down)) {
    h.harm += MIXING_HARM;
    h.sanity = Math.max(0, h.sanity - DOUBLING_SANITY);
  }
  h.active = h.active.filter((a) => a.id !== id);
  h.active.push({ id, left: s.lasts, down: false });
  return true;
}

/** Let `dt` seconds pass: effects wear off into their come-down, then end. */
export function step(h: Habit, dt: number): void {
  h.clock += dt;
  const working = h.active.some((a) => !a.down);
  const coming = h.active.some((a) => a.down);
  const before = h.sanity;
  if (working) h.sanity -= DRAIN * dt;
  else if (coming) h.sanity -= COMEDOWN_DRAIN * dt;
  else h.sanity += RECOVERY * dt;
  h.sanity = Math.min(100, Math.max(0, h.sanity));
  if (h.sanity === 0 && before > 0) h.breakdown = true;
  const next: Habit["active"] = [];
  for (const a of h.active) {
    a.left -= dt;
    if (a.left > 0) next.push(a);
    else if (!a.down && substance(a.id).comedown > 0) next.push({ id: a.id, left: substance(a.id).comedown + a.left, down: true });
  }
  h.active = next;
}

export type Effects = {
  /** Multiplies walking and running speed. */
  pace: number;
  /** Multiplies damage taken. */
  resist: number;
  /** Multiplies health regained. */
  regen: number;
  /** Multiplies aim error. */
  spread: number;
  /** How much the view sways, 0 for none. */
  wobble: number;
  /** A CSS filter for the view, "none" when sober. */
  filter: string;
};

/** What everything you have taken adds up to now. */
export function effects(h: Habit): Effects {
  const e: Effects = { pace: 1, resist: 1, regen: 1, spread: 1, wobble: 0, filter: "none" };
  const filters: string[] = [];
  const turn = Math.round((h.clock * 40) % 360);
  for (const a of h.active) {
    const kind = substance(a.id).kind;
    if (a.down) {
      // come-downs and withdrawal
      if (kind === "opioid") {
        e.resist *= 1.4;
        e.pace *= 0.85;
        filters.push("saturate(0.5) brightness(0.85)");
      } else {
        e.pace *= 0.75;
        filters.push("saturate(0.6) brightness(0.9)");
      }
      continue;
    }
    switch (kind) {
      case "cannabis":
        e.pace *= 0.9;
        e.regen *= 1.5;
        e.wobble += 0.2;
        filters.push("saturate(1.3) contrast(0.95) sepia(0.15)");
        break;
      case "stimulant":
        e.pace *= 1.4;
        e.spread *= 1.8;
        e.wobble += 0.15;
        filters.push("saturate(1.7) contrast(1.15)");
        break;
      case "empathogen":
        e.pace *= 1.15;
        e.resist *= 0.85;
        e.wobble += 0.3;
        filters.push("saturate(2) brightness(1.1)");
        break;
      case "dissociative":
        e.pace *= 0.6;
        e.resist *= 0.6;
        e.spread *= 2;
        e.wobble += 0.6;
        filters.push("blur(2px) contrast(0.85)");
        break;
      case "opioid":
        e.resist *= 0.5;
        e.regen *= 3;
        e.pace *= 0.8;
        filters.push("blur(1.5px) brightness(1.05) saturate(0.8)");
        break;
      case "psychedelic":
        e.wobble += 1;
        filters.push(`hue-rotate(${turn}deg) saturate(2)`);
        break;
    }
  }
  if (h.sanity < SHAKY) {
    const lost = (SHAKY - h.sanity) / SHAKY; // 0 at the threshold, 1 at none
    e.wobble += 0.6 * lost;
    e.spread *= 1 + lost;
    filters.push(`grayscale(${(0.7 * lost).toFixed(2)}) contrast(${(1 + 0.3 * lost).toFixed(2)})`);
  }
  if (filters.length) e.filter = filters.join(" ");
  return e;
}
