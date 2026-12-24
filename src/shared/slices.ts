/**
 * Long jobs done a little at a time. A job is a generator that gives way (yields) after each small piece of work; the
 * native game's host goes on with it for a few milliseconds a frame (port.ts sectorWork), so a square of the map
 * coming or going never holds a frame up. What a job makes is put in use only once it's whole. `finish` does the
 * lot at once, for whoever can wait (the web game's loading, the tests).
 */
export type Job<T = void> = Generator<void, T>;

/** `run` given `list` a batch of `size` at a time, giving way after each. */
export function* batches<T>(list: readonly T[], size: number, run: (batch: T[]) => void): Job {
  for (let k = 0; k < list.length; k += size) {
    run(list.slice(k, k + size));
    yield;
  }
}

/** The whole of a job, now. */
export function finish<T>(job: Job<T>): T {
  for (;;) {
    const step = job.next();
    if (step.done) return step.value;
  }
}
