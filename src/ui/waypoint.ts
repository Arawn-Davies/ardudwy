/**
 * The waypoint you set on the large map (right-click, or the pad's button at its middle), as GTA's: shown on both
 * maps, with the way there by road drawn, its distance on the HUD, cleared when you get there. Pure; main.ts and the
 * port hold it, the maps draw it.
 */

export type Point = { x: number; z: number };

/** Within this (metres) you've arrived: it's cleared. */
export const ARRIVE = 25;
/** Further than this (metres) off the drawn route and it's worked out again. */
const STRAY = 40;
/** The waypoint's pin kept this far (pixels) inside the round corner map's edge. */
const PIN_INSET = 10;

/** The waypoint after a click at `at`: cleared if the click was on it (within `near` metres), else there. */
export function toggleWaypoint(cur: Point | undefined, at: Point, near: number): Point | undefined {
  if (cur && Math.hypot(cur.x - at.x, cur.z - at.z) <= near) return undefined;
  return { x: at.x, z: at.z };
}

export const arrived = (wp: Point, you: Point) => Math.hypot(wp.x - you.x, wp.z - you.z) <= ARRIVE;

/** The line drawn: from you, along `route` (the roads' points, routeBetween's), to the waypoint. */
export function routePoints(route: Point[] | undefined, from: Point, to: Point): number[] {
  return [from.x, from.z, ...(route ?? []).flatMap((p) => [p.x, p.z]), to.x, to.z];
}

/** Whether you're off the route (flat x, z points) far enough that it wants working out again. */
export function strayed(route: number[], you: Point): boolean {
  if (route.length < 4) return true;
  let best = Infinity;
  for (let i = 2; i < route.length; i += 2) {
    const ax = route[i - 2], az = route[i - 1], dx = route[i] - ax, dz = route[i + 1] - az;
    const l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((you.x - ax) * dx + (you.z - az) * dz) / l2)) : 0;
    best = Math.min(best, Math.hypot(you.x - (ax + t * dx), you.z - (az + t * dz)));
  }
  return best > STRAY;
}

/** "40 m", "950 m", "1.2 km", "23 km". */
export function distanceText(m: number): string {
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  if (m < 10000) return `${(m / 1000).toFixed(1)} km`;
  return `${Math.round(m / 1000)} km`;
}

/** Where on the round map (`size` pixels across) a point at (px, py) is shown: there, or pinned to the edge. */
export function edgePin(px: number, py: number, size: number): { px: number; py: number; pinned: boolean } {
  const c = size / 2, r = c - PIN_INSET;
  const dx = px - c, dy = py - c, d = Math.hypot(dx, dy);
  if (d <= r) return { px, py, pinned: false };
  return { px: c + (dx / d) * r, py: c + (dy / d) * r, pinned: true };
}

/**
 * Which way to the waypoint this frame: "straight" (flying: as the crow flies, from where you are, every frame: no
 * roads in the air), "road" (on the ground, worked out again by road: a second since the last and you've strayed
 * off it or the roads held have changed; or at once, just down from flying), or undefined (keep the one you have).
 * The web game's (main.ts) and the native ports' (shared/port.ts).
 */
export function wayDue(s: { flying: boolean; flown: boolean; since: number; strayed: boolean; roadsChanged: boolean }): "straight" | "road" | undefined {
  if (s.flying) return "straight";
  if (s.flown) return "road";
  return s.since > 1 && (s.strayed || s.roadsChanged) ? "road" : undefined;
}
