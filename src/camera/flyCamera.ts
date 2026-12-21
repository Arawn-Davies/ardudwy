import * as THREE from "three";

/** `pace`: the speed, times (God Mode's fly speed). */
export type FlyInput = { forward: number; right: number; up: number; boost: boolean; pace?: number };

/** Metres the flying camera stays above the floor. */
export const EYE_CLEARANCE = 1.7;

const SPEED = 22; // metres per second
const BOOST = 5; // with Shift
const EASE = 0.4; // seconds: how quickly the camera gathers speed (it stops at once)

/**
 * The keys flying free (KeyboardEvent codes held): W A S D move, Space up, Shift down, C faster. On a controller
 * (the web game's pad sends its buttons as keys, `fromPad`: B is C's key, L3 Shift's), as it always was: the
 * `stick` moves, A up, B down, L3 faster.
 */
export function flyInput(held: Set<string>, stick: { x: number; y: number } = { x: 0, y: 0 }, fromPad: Set<string> = new Set()): FlyInput {
  const on = (code: string) => (held.has(code) ? 1 : 0);
  const key = (code: string) => (held.has(code) && !fromPad.has(code) ? 1 : 0);
  const pad = (code: string) => (held.has(code) && fromPad.has(code) ? 1 : 0);
  const shiftKey = Math.max(key("ShiftLeft"), key("ShiftRight"));
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  return {
    forward: clamp(on("KeyW") - on("KeyS") + stick.y),
    right: clamp(on("KeyD") - on("KeyA") + stick.x),
    up: on("Space") - shiftKey - pad("KeyC"),
    boost: key("KeyC") > 0 || pad("ShiftLeft") > 0,
  };
}

/** Move `pos` for one frame. Yaw 0 looks north (-Z); positive yaw turns left; positive pitch looks up. */
export function stepFly(
  pos: THREE.Vector3,
  yaw: number,
  pitch: number,
  input: FlyInput,
  dt: number,
  /** Carried from frame to frame, the camera eases up to speed (and stops at once); without it, it moves at once. */
  velocity?: THREE.Vector3,
): void {
  const speed = SPEED * (input.boost ? BOOST : 1) * (input.pace ?? 1);
  const cp = Math.cos(pitch);
  const tx = (-Math.sin(yaw) * cp * input.forward + Math.cos(yaw) * input.right) * speed;
  const ty = (Math.sin(pitch) * input.forward + input.up) * speed;
  const tz = (-Math.cos(yaw) * cp * input.forward - Math.sin(yaw) * input.right) * speed;
  if (!velocity) {
    pos.x += tx * dt;
    pos.y += ty * dt;
    pos.z += tz * dt;
    return;
  }
  // gathering speed eases up to it; slowing (a key let go, or turned away) is at once: it moves only while a
  // key's held, never drifting on (each way on its own: let go of W while holding D, and it stops going forward)
  const k = 1 - Math.exp(-dt / EASE);
  const toward = (v: number, t: number) => (t === 0 || v * t < 0 || Math.abs(t) < Math.abs(v) ? t : v + (t - v) * k);
  velocity.set(toward(velocity.x, tx), toward(velocity.y, ty), toward(velocity.z, tz));
  pos.addScaledVector(velocity, dt);
}

/** Lift `pos` so it is at least `clearance` metres above `ground`. */
export function keepAboveGround(pos: THREE.Vector3, ground: number, clearance: number): void {
  if (pos.y < ground + clearance) pos.y = ground + clearance;
}
