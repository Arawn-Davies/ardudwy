/** How serious each crime is: a witnessed crime raises the wanted level to at least this. */
export const CRIME = { possession: 1, damage: 1, assault: 1, carTheft: 1, shooting: 2, killing: 3, policeAssault: 4 } as const;

export const MAX_LEVEL = 5;
const COOL_OFF = 20; // seconds out of sight of the police to drop one level
const REPEATS = 3; // further crimes at or below the level that raise it by one

export type Wanted = { level: number; unseen: number; heat?: number };

export function newWanted(): Wanted {
  return { level: 0, unseen: 0 };
}

/**
 * Record a crime. Unwitnessed crimes go unnoticed. A more serious crime
 * raises the level to its seriousness; every few at or below the level add one.
 */
export function crime(w: Wanted, seriousness: number, witnessed: boolean): void {
  if (!witnessed) return;
  w.unseen = 0;
  if (seriousness > w.level) {
    w.level = Math.min(MAX_LEVEL, seriousness);
    w.heat = 0;
    return;
  }
  w.heat = (w.heat ?? 0) + 1;
  if (w.heat >= REPEATS) {
    w.level = Math.min(MAX_LEVEL, w.level + 1);
    w.heat = 0;
  }
}

/** Advance time; `seen` is whether any police officer can see you. */
export function stepWanted(w: Wanted, dt: number, seen: boolean): void {
  if (w.level === 0 || seen) {
    w.unseen = 0;
    return;
  }
  w.unseen += dt;
  if (w.unseen >= COOL_OFF) {
    w.level -= 1;
    w.unseen = 0;
  }
}

const LOTS = 50; // half a car's worth (car.ts crashDamage): one crash at 35 mph, three at 22; your own car's still going
const FORGOTTEN = 0.5; // of it a second

/** The damage you've lately done to what isn't yours: other people's cars, walls, buildings. */
export type Havoc = { done: number };

export function newHavoc(): Havoc {
  return { done: 0 };
}

/**
 * Add `cost` of damage. True once it comes to a lot and someone knows of it (they ring the police), and the count
 * starts again; a lot that nobody knows of waits for somebody to see the next of it.
 */
export function wreak(h: Havoc, cost: number, known: boolean): boolean {
  if (cost <= 0) return false;
  h.done = Math.min(LOTS, h.done + cost);
  if (h.done < LOTS || !known) return false;
  h.done = 0;
  return true;
}

export function stepHavoc(h: Havoc, dt: number): void {
  h.done = Math.max(0, h.done - FORGOTTEN * dt);
}
