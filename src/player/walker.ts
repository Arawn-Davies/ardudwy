import * as THREE from "three";

/** `landed`: how fast (m/s, downwards) it came down onto the ground this step, if it did. */
export type Walker = { pos: THREE.Vector3; vy: number; grounded: boolean; landed?: number };

/** m/s: a landing slower than this does no harm (about a 6 m drop). */
export const SAFE_LANDING = 11;
/** m/s: a landing this fast or faster is the end of you (about a 30 m drop). */
export const FATAL_LANDING = 24;
/** The harm (0 to 100) of landing at `speed` m/s. */
export const fallDamage = (speed: number): number => (speed <= SAFE_LANDING ? 0 : Math.min(100, ((speed - SAFE_LANDING) / (FATAL_LANDING - SAFE_LANDING)) * 100));
export type WalkInput = { forward: number; right: number; run: boolean; jump: boolean; pace?: number };

const WALK_SPEED = 2.5; // metres per second
const RUN_SPEED = 6;
const GRAVITY = 20; // metres per second squared
const JUMP_SPEED = 6; // about 0.9 m high
const STEP_DOWN = 0.6; // metres the walker will step down without falling
const MAX_CLIMB = 1.1; // rise over run (about 48 degrees): steeper than this is a cliff you can't walk up
const LOOK_AHEAD = 0.6; // metres ahead the slope is judged over, so a kerb or a stair isn't taken for a cliff
const HEAD_HEIGHT = 1.3; // where the follow camera looks from, a little above the figure

/**
 * Advance a walker one frame. `pos` is where their feet are. Heading 0 faces
 * north (-Z); positive yaw turns left. `floorAt` is the solid ground.
 */
/** Metres the camera trails you on foot, and indoors; how high indoors it may rise (under the ceiling). */
export const FOLLOW_DISTANCE = 4.5;
export const INDOOR_DISTANCE = 1.6;
export const INDOOR_HEIGHT = 2.2;
/** Metres to your right the camera sits, so the crosshair isn't hidden behind you. */
export const SHOULDER = 0.9;
/** Metres the follow camera stays above the floor. */
export const CAMERA_CLEARANCE = 0.4;
/** Metres within which you can get into your car. */
export const REACH = 5;
/** Where a camera at yaw, pitch (as the game's camera.rotation, order YXZ) looks: a unit vector. */
export function lookDirection(yaw: number, pitch: number): { x: number; y: number; z: number } {
  const cp = Math.cos(pitch);
  return { x: -Math.sin(yaw) * cp, y: Math.sin(pitch), z: -Math.cos(yaw) * cp };
}

/** m/s down under a parachute, at most. */
export const CHUTE_FALL = 5;

/** Metres: how wide a body on foot is, for keeping clear of walls. */
export const WALKER_RADIUS = 0.22;
/** How far off the ground you are, mid-jump, before a fence is under you (you hop it). */
export const HOP_CLEAR = 0.3;

export function stepWalker(
  w: Walker,
  input: WalkInput,
  yaw: number,
  dt: number,
  floorAt: (x: number, z: number) => number,
): void {
  w.landed = 0;
  let f = input.forward;
  let r = input.right;
  const len = Math.hypot(f, r);
  if (len > 1) {
    f /= len;
    r /= len;
  }
  const d = (input.run ? RUN_SPEED : WALK_SPEED) * (input.pace ?? 1) * dt;
  const mx = (-Math.sin(yaw) * f + Math.cos(yaw) * r) * d;
  const mz = (-Math.cos(yaw) * f - Math.sin(yaw) * r) * d;
  if (w.grounded && d > 0 && (mx !== 0 || mz !== 0)) {
    // on your feet you can't walk up a cliff: judge the slope a little ahead
    const m = Math.hypot(mx, mz);
    const here = floorAt(w.pos.x, w.pos.z);
    const ahead = floorAt(w.pos.x + (mx / m) * LOOK_AHEAD, w.pos.z + (mz / m) * LOOK_AHEAD);
    const next = floorAt(w.pos.x + mx, w.pos.z + mz);
    if (next > here + 0.02 && (ahead - here) / LOOK_AHEAD > MAX_CLIMB) {
      // too steep: stay put (a jump can still get you up a low ledge)
      if (input.jump) {
        w.vy = JUMP_SPEED;
        w.grounded = false;
      }
      return;
    }
  }
  w.pos.x += mx;
  w.pos.z += mz;
  const floor = floorAt(w.pos.x, w.pos.z);

  if (w.grounded && input.jump) {
    w.vy = JUMP_SPEED;
    w.grounded = false;
  }
  if (w.grounded) {
    if (floor >= w.pos.y - STEP_DOWN) {
      w.pos.y = floor; // up a rise or down a step: stay on the ground
      return;
    }
    w.grounded = false; // walked off an edge
    w.vy = 0;
  }
  w.vy -= GRAVITY * dt;
  w.pos.y += w.vy * dt;
  if (w.pos.y <= floor) {
    w.landed = -w.vy; // how hard you came down
    w.pos.y = floor;
    w.vy = 0;
    w.grounded = true;
  }
}

/**
 * Camera position `distance` metres behind a walker's head, on the line they
 * are looking along, and `shoulder` metres to their right.
 */
export function followCamera(
  feet: THREE.Vector3,
  yaw: number,
  pitch: number,
  distance: number,
  shoulder = 0,
): THREE.Vector3 {
  const cp = Math.cos(pitch);
  return new THREE.Vector3(
    feet.x + Math.sin(yaw) * cp * distance + Math.cos(yaw) * shoulder,
    feet.y + HEAD_HEIGHT - Math.sin(pitch) * distance,
    feet.z + Math.cos(yaw) * cp * distance - Math.sin(yaw) * shoulder,
  );
}
