export type Weapon = {
  id: string;
  name: string;
  /** Health taken from whoever is hit. */
  damage: number;
  /** Metres. */
  range: number;
  /** Seconds before it can be used again. */
  cooldown: number;
  /** Radians of random aim error. */
  spread: number;
  /** Whether using it is heard across the street. */
  loud: boolean;
};

export const WEAPONS: Weapon[] = [
  { id: "fists", name: "Fists", damage: 15, range: 1.6, cooldown: 0.45, spread: 0, loud: false },
  { id: "pistol", name: "Pistol", damage: 34, range: 60, cooldown: 0.35, spread: 0.012, loud: true },
];

export type Arsenal = { current: Weapon; readyAt: number };

export function newArsenal(): Arsenal {
  return { current: WEAPONS[0], readyAt: 0 };
}

/** Switch to weapon `n` (1 is the first); unknown numbers change nothing. */
export function select(a: Arsenal, n: number): void {
  const w = WEAPONS[n - 1];
  if (w) a.current = w;
}

export function canFire(a: Arsenal, now: number): boolean {
  return now >= a.readyAt;
}

/** Use the current weapon at time `now` (seconds); it is then unready for its cooldown. */
export function pull(a: Arsenal, now: number): void {
  a.readyAt = now + a.current.cooldown;
}
