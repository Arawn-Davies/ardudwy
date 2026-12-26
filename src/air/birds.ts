import type { Aircraft } from "./flight";
import { AIRCRAFT } from "./types";

type Position = { x:number; y:number; z:number };
export const engineCount = (a: Aircraft) => a.kind === "trijet" ? 3 : a.kind === "twinjet" ? 2 : 1;

/** Test the swept path once per bird encounter, including fast passes between frames. */
export function birdStrike(a: Aircraft, from: Position, bird: Position, random = Math.random) {
  if (a.grounded || a.wrecked || a.speed < 18) return;
  const dx = a.x-from.x, dy = a.y-from.y, dz = a.z-from.z;
  const bx = bird.x-from.x, by = bird.y-from.y, bz = bird.z-from.z;
  const t = Math.max(0,Math.min(1,(dx*bx+dy*by+dz*bz)/(dx*dx+dy*dy+dz*dz || 1)));
  const lateral = Math.hypot(bx-t*dx,bz-t*dz), span = AIRCRAFT[a.kind].span;
  if (lateral > span/2 || Math.abs(by-t*dy) > 1.2) return;
  const engines = engineCount(a);
  const intake = engines === 1 ? lateral < 1.4 : Math.abs(lateral-span*0.17) < 1.6 || (engines === 3 && lateral < 1.5);
  if (!a.unbreakable && intake && (a.failed ?? 0) < engines && random() < Math.min(0.6, a.speed/350)) {
    a.failed = (a.failed ?? 0)+1;
    return "Engine failure";
  }
  return "Bird strike";
}
