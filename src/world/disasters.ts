/**
 * Natural disasters: once in a while (a 1% chance each game hour) the coast turns on you. A storm surge
 * floods the low ground, an earthquake shakes the town, or a gale blows through with lightning. Each
 * builds, peaks and dies away over its length (game minutes).
 */

export const DISASTER_CHANCE = 0.01;
export type DisasterKind = "surge" | "earthquake" | "gale";
export type Disaster = { kind: DisasterKind; start: number; length: number };

const LENGTHS: Record<DisasterKind, number> = { surge: 90, earthquake: 3, gale: 120 };

/** Roll for a disaster beginning at `now` (game minutes since the start): one in a hundred. */
export function rollDisaster(rand: () => number, now: number): Disaster | undefined {
  if (rand() >= DISASTER_CHANCE) return undefined;
  const kinds: DisasterKind[] = ["surge", "earthquake", "gale"];
  const kind = kinds[Math.floor(rand() * kinds.length) % kinds.length];
  return { kind, start: now, length: LENGTHS[kind] };
}

/** How strong it is at `now`, 0 to 1: rising through its first half, falling through its second. */
export function intensityOf(d: Disaster, now: number): number {
  const t = (now - d.start) / d.length;
  if (t <= 0 || t >= 1) return 0;
  return Math.sin(t * Math.PI) ** 0.7;
}
