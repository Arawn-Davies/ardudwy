import * as THREE from "three";

export type FlyInput = { forward: number; right: number; up: number; boost: boolean };

/** Metres the flying camera stays above the floor. */
export const EYE_CLEARANCE = 1.7;

const SPEED = 22; // metres per second
const BOOST = 5; // with Shift
const EASE = 0.4; // seconds: how quickly the camera gathers speed or drifts to a stop

/** Move `pos` for one frame. Yaw 0 looks north (-Z); positive yaw turns left; positive pitch looks up. */
export function stepFly(
  pos: THREE.Vector3,
  yaw: number,
  pitch: number,
  input: FlyInput,
  dt: number,
  /** Carried from frame to frame, the camera eases up to speed and drifts to a stop; without it, it moves at once. */
  velocity?: THREE.Vector3,
): void {
  const speed = SPEED * (input.boost ? BOOST : 1);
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
  const k = 1 - Math.exp(-dt / EASE);
  velocity.x += (tx - velocity.x) * k;
  velocity.y += (ty - velocity.y) * k;
  velocity.z += (tz - velocity.z) * k;
  pos.addScaledVector(velocity, dt);
}

/** Lift `pos` so it is at least `clearance` metres above `ground`. */
export function keepAboveGround(pos: THREE.Vector3, ground: number, clearance: number): void {
  if (pos.y < ground + clearance) pos.y = ground + clearance;
}
