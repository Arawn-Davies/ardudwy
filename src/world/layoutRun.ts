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

/** Every step, with `frame()` (a frame drawn) after each step and after each part of a step that yields. */
export async function spreadSteps(steps: LayoutStep[], frame: () => Promise<void>, timed?: (ms: number) => void): Promise<void> {
  for (const step of steps) {
    let t0 = performance.now();
    const r = step();
    if (parts(r)) {
      for (;;) {
        const n = r.next();
        timed?.(performance.now() - t0);
        if (n.done) break;
        await frame();
        t0 = performance.now();
      }
    } else timed?.(performance.now() - t0);
    await frame();
  }
}
