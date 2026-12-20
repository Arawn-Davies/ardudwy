/**
 * The flight between two regions (the roadmap's "flying east" scene): the screen fades to black, a short scene of
 * your aircraft over the clouds plays, the place you're going named, and the other region opens. Pure: the web
 * game (main.ts) and the native host (app.cpp) draw it from these.
 */

/** Seconds: the fade to black, then the scene. */
export const CROSSING = { fade: 1.5, scene: 3 };
/** Seconds the scene takes to come up out of the black, and to go back down into it. */
const EDGE = 0.6;

/** How the crossing stands `t` seconds in: the black over the game (0 to 1), the scene over the black (0 to 1),
 * how far through the scene (0 to 1), and whether it's time to go. */
export function crossingAt(t: number): { black: number; scene: number; progress: number; go: boolean } {
  const black = Math.min(1, Math.max(0, t / CROSSING.fade));
  const s = t - CROSSING.fade;
  const scene = s <= 0 ? 0 : Math.max(0, Math.min(1, s / EDGE, (CROSSING.scene - s) / EDGE));
  return { black, scene, progress: Math.min(1, Math.max(0, s / CROSSING.scene)), go: s >= CROSSING.scene };
}

const CLOUDS = 14;
/** The clouds `t` seconds into the scene, on a view `width` pixels across (in a 0 to 1 height): each where it is
 * (x, y), its size (r) and how light it is. `dir` 1 flying east (they pass right to left), -1 west. */
export function cloudsAt(t: number, dir: number, width: number): { x: number; y: number; r: number; shade: number }[] {
  const out: { x: number; y: number; r: number; shade: number }[] = [];
  let seed = 0x2545f491;
  const rand = () => ((seed = (seed * 1103515245 + 12345) >>> 0), seed / 4294967296);
  for (let i = 0; i < CLOUDS; i++) {
    const near = rand(); // 0 far, 1 near
    const r = 30 + near * 90;
    const speed = 80 + near * 380; // pixels a second
    const span = width + 2 * r;
    const x0 = rand() * span;
    const x = ((((x0 - dir * speed * t) % span) + span) % span) - r;
    out.push({ x, y: 0.55 + near * 0.4 + (rand() - 0.5) * 0.08, r, shade: 0.75 + near * 0.25 });
  }
  return out;
}
