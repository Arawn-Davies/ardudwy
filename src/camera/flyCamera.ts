import * as THREE from "three";

export type FlyInput = { forward: number; right: number; up: number; boost: boolean };

const SPEED = 30; // metres per second
const BOOST = 10;

/** Move `pos` for one frame. Yaw 0 looks north (-Z); positive yaw turns left; positive pitch looks up. */
export function stepFly(
  pos: THREE.Vector3,
  yaw: number,
  pitch: number,
  input: FlyInput,
  dt: number,
): void {
  const d = SPEED * (input.boost ? BOOST : 1) * dt;
  const cp = Math.cos(pitch);
  pos.x += (-Math.sin(yaw) * cp * input.forward + Math.cos(yaw) * input.right) * d;
  pos.y += (Math.sin(pitch) * input.forward + input.up) * d;
  pos.z += (-Math.cos(yaw) * cp * input.forward - Math.sin(yaw) * input.right) * d;
}

/** Lift `pos` so it is at least `clearance` metres above `ground`. */
export function keepAboveGround(pos: THREE.Vector3, ground: number, clearance: number): void {
  if (pos.y < ground + clearance) pos.y = ground + clearance;
}
