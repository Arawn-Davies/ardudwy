/** Milliseconds early a refresh may come and still count as on time (the browser's timing wobbles). */
const SLACK = 2;

/**
 * The frame rate limit (Video Settings): whether to draw at this screen refresh, at most `cap` a second
 * (0: every refresh). Each frame due is set a whole interval after the last one was due, not after it was
 * drawn, so the average holds at the limit whatever the screen's own rate (60, 120, 144 Hz). A steady 30
 * is easier on the eye than a frame rate wandering between 20 and 50.
 */
export function createFrameCap() {
  let next = -Infinity;
  return (now: number, cap: number): boolean => {
    if (cap <= 0) return true;
    if (now < next - SLACK) return false;
    const interval = 1000 / cap;
    // behind by more than a frame (a hitch, or back from the background): start again from now
    next = now - next > interval ? now + interval : next + interval;
    return true;
  };
}
