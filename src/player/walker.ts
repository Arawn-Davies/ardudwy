import * as THREE from "three";

/** `landed`: how fast (m/s, downwards) it came down onto the ground this step, if it did. */
export type Walker = { pos: THREE.Vector3; vy: number; grounded: boolean; landed?: number };

/** m/s: a landing slower than this does no harm (about a 6 m drop). */
export const SAFE_LANDING = 11;
/** m/s: a landing this fast or faster is the end of you (about a 30 m drop). */
export const FATAL_LANDING = 24;
/** The harm (0 to 100) of landing at `speed` m/s. */
export const fallDamage = (speed: number): number => (speed <= SAFE_LANDING ? 0 : Math.min(100, ((speed - SAFE_LANDING) / (FATAL_LANDING - SAFE_LANDING)) * 100));
/** `swimming`: out of your depth (swimFloor): no jumping, and coming down into the water doesn't hurt. */
export type WalkInput = { forward: number; right: number; run: boolean; jump: boolean; pace?: number; swimming?: boolean; parachute?: boolean };

/**
 * Swimming, your feet this far under the water's surface: your head and shoulders out. (The people are life-size,
 * npc/human.ts FIGURE_SCALE: 1.77 m tall, so these are theirs.)
 */
export const SWIM_SINK = 1.25;
/** Water deeper than this, metres, and you swim (up to your chest); shallower, you wade on the bottom. */
export const WADE_DEPTH = 1.0;
/** Your pace swimming, a share of walking's. */
export const SWIM_PACE = 0.35;

/**
 * What a walker stands on at a spot: `ground` (the bed under any water), the water's `surface` there
 * (water.ts waterSurface: undefined where it's dry) and the sea's level now. In the shallows you wade on the
 * bottom; out of your depth in the sea, or in a lake, the reservoir or a river (whose bed the survey doesn't see:
 * it measures the water's surface), you swim, your feet SWIM_SINK under it.
 */
export function swimFloor(ground: number, surface: number | undefined, sea: number): { floor: number; swimming: boolean } {
  if (surface === undefined) return { floor: ground, swimming: false };
  // a lake's bank inside its outline, standing above the water: dry (you climb out onto it)
  if (surface !== sea && ground > surface + 0.05) return { floor: ground, swimming: false };
  const deep = surface !== sea || surface - ground > WADE_DEPTH;
  // (never below the bottom: in the sea just out of your depth, your feet on it)
  return deep ? { floor: surface !== sea ? surface - SWIM_SINK : Math.max(ground, surface - SWIM_SINK), swimming: true } : { floor: ground, swimming: false };
}

const WALK_SPEED = 2.5; // metres per second
const RUN_SPEED = 6;
const GRAVITY = 20; // metres per second squared
const JUMP_SPEED = 6; // about 0.9 m high
const STEP_DOWN = 0.6; // metres the walker will step down without falling
const MAX_CLIMB = 1.1; // rise over run (about 48 degrees): steeper than this is a cliff you can't walk up
const LOOK_AHEAD = 0.6; // metres ahead the slope is judged over, so a kerb or a stair isn't taken for a cliff
const HEAD_HEIGHT = 1.6; // where the follow camera looks from, about the figure's eyes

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
export const CHUTE_FALL = 3.6;

/** Metres: how wide a body on foot is, for keeping clear of walls. */
export const WALKER_RADIUS = 0.25; // (an adult's shoulders, about 0.5 m across: room for a 0.5 m stair tread against a wall, as the castle's)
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
    // (swimming, a bank no higher than the water's surface and a step: you haul yourself out onto it)
    const haul = input.swimming && ahead - here <= SWIM_SINK + 0.5;
    if (next > here + 0.02 && (ahead - here) / LOOK_AHEAD > MAX_CLIMB && !haul) {
      // too steep: stay put (a jump can still get you up a low ledge)
      if (input.jump && !input.swimming) {
        w.vy = JUMP_SPEED;
        w.grounded = false;
      }
      return;
    }
  }
  w.pos.x += mx;
  w.pos.z += mz;
  const floor = floorAt(w.pos.x, w.pos.z);

  if (w.grounded && input.jump && !input.swimming) {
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
  // Apply drag before integrating position, including on long frames.
  if (input.parachute) w.vy += (-CHUTE_FALL - w.vy) * (1 - Math.exp(-4 * dt));
  else w.vy -= GRAVITY * dt;
  w.pos.y += w.vy * dt;
  if (w.pos.y <= floor) {
    w.landed = input.swimming ? 0 : -w.vy; // how hard you came down (into the water: it doesn't hurt)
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
  orbit = 0,
): THREE.Vector3 {
  // The side and front views follow the head, easing out of the aiming offset.
  const front = (1 - Math.cos(orbit)) * 0.5;
  shoulder *= (1 - front) ** 2;
  distance *= 1 - 0.52 * front;
  yaw += orbit;
  const cp = Math.cos(pitch);
  return new THREE.Vector3(
    feet.x + Math.sin(yaw) * cp * distance + Math.cos(yaw) * shoulder,
    feet.y + HEAD_HEIGHT - Math.sin(pitch) * distance,
    feet.z + Math.cos(yaw) * cp * distance - Math.sin(yaw) * shoulder,
  );
}

/** Driving: how far above the car's own follow height the chase camera rides (with CHASE_DISTANCE, in car.ts). */
export const CHASE_LIFT = 1.1;
/** Riding a bus or coach: the camera this far behind its middle and lifted over its roof (it's 12 m long). */
export const RIDE_DISTANCE = 15;
export const RIDE_LIFT = 2.4;

/**
 * The chase camera: behind (x, y, z) along `yaw` and `pitch`, `distance` metres back, and `lift` metres higher
 * than the follow camera's head height: back and up enough to see the road ahead over the vehicle. The web
 * game and the ports both use it, driving, cycling and riding a bus or coach.
 */
export function chaseCamera(at: { x: number; y: number; z: number }, yaw: number, pitch: number, distance: number, lift: number): THREE.Vector3 {
  const c = followCamera(new THREE.Vector3(at.x, at.y, at.z), yaw, pitch, distance);
  c.y += lift;
  return c;
}
