/** A boat's controls from a controller (or a touch screen's stick), web and native the same. */

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/** RT ahead and LT astern, or the stick pushed ahead or back; the stick across steers. */
export function boatControl(p: { moveX: number; moveY: number; throttle?: number; brake?: number }): { throttle: number; steer: number } {
  return { throttle: clamp(-p.moveY + (p.throttle ?? 0) - (p.brake ?? 0)) || 0, steer: clamp(p.moveX) || 0 };
}

/** Whether RT fights and LT aims: on foot, not sat in a boat (where they're its throttle). */
export function triggersFight(mode: string, boating: number): boolean {
  return mode === "walk" && boating < 0;
}
