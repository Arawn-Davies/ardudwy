/**
 * The camera's zoom, from the mouse wheel: a factor (on the chase camera's distance in a vehicle, on the view's
 * width flying) eased towards where the wheel last put it, a step at a time, as GTA's. Past its nearest, with a
 * first-person view (in a car: you at the wheel), one step more in goes into that.
 */
const STEP = 1.2; // (each click of the wheel: a fifth nearer or farther)
const EASE = 8; // (per second: most of the way there in a quarter of a second)

export function createZoom(o: { min: number; max: number; firstPerson?: boolean }) {
  let want = 1, now = 1;
  let inside = false; // the first-person view
  let canInside = !!o.firstPerson;
  return {
    /** A click of the wheel: +1 in, -1 out. */
    by(steps: number) {
      if (steps > 0 && canInside && want <= o.min + 1e-9) inside = true;
      else if (steps < 0 && inside) inside = false;
      else want = Math.min(o.max, Math.max(o.min, want / STEP ** steps));
    },
    step(dt: number) {
      now += (want - now) * (1 - Math.exp(-EASE * dt));
      return now;
    },
    now: () => now,
    firstPerson: () => inside,
    /** Whether there's a first-person view here (a car's seat; not a bike's): without one, out of it. */
    allowFirstPerson(on: boolean) {
      canInside = on;
      if (!on) inside = false;
    },
  };
}
