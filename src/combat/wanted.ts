/** How serious each crime is: a witnessed crime raises the wanted level to at least this. */
export const CRIME = { possession: 1, assault: 1, carTheft: 1, shooting: 2, killing: 3, policeAssault: 4 } as const;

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
