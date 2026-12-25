import type { Job } from "../shared/slices";

/**
 * Running the world's layout steps (world.ts layoutSteps): all at once at the start, or spread over frames as
 * sectors come and go. A step is a function, or a generator that yields between its parts (a layer whose
 * work would be a stall of half a second in one frame, split where it can be).
 */
export type LayoutStep = () => void | Generator<void, void, void>;

const parts = (r: void | Generator<void, void, void>): r is Generator<void, void, void> => !!r && typeof (r as Generator).next === "function";

/** Every step, and every part of each, now. */
export function runSteps(steps: LayoutStep[]): void {
  for (const step of steps) {
    const r = step();
    if (parts(r)) for (let n = r.next(); !n.done; n = r.next());
  }
}

/** Every step, with `frame()` (a frame drawn) after each step and after each part of a step that yields; with a
 * `budget`, only once that many milliseconds' work is done since the last one, so a step can yield as often as it
 * likes: a part's as long as the budget, however fast the machine or big the town. */
export async function spreadSteps(steps: LayoutStep[], frame: () => Promise<void>, timed?: (ms: number) => void, budget = 0): Promise<void> {
  let t0 = performance.now(), owed = false;
  const pause = async (last = false) => {
    const ms = performance.now() - t0;
    owed = ms < budget;
    if (owed && !last) return;
    timed?.(ms);
    await frame();
    t0 = performance.now();
  };
  for (const step of steps) {
    const r = step();
    if (parts(r)) while (!r.next().done) await pause();
    await pause();
  }
  if (owed) await pause(true);
}

/** One job (slices.ts), a frame drawn each time `budget` milliseconds of it are done: what it returns. */
export async function spreadJob<T>(job: Job<T>, frame: () => Promise<unknown>, budget: number): Promise<T> {
  for (let t0 = performance.now(); ; ) {
    const n = job.next();
    if (n.done) return n.value;
    if (performance.now() - t0 < budget) continue;
    await frame();
    t0 = performance.now();
  }
}
