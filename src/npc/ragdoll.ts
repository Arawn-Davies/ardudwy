/**
 * A ragdoll, simply: a body thrown by a blow (a car, a punch, a bullet) that
 * flies, tumbles, bounces and slides to a stop lying flat, its arms and legs
 * flailing on springs while it moves and coming to rest every which way.
 * Not a full physics engine; enough to look like a body and not a toppled
 * statue.
 */

const GRAVITY = 9.81;
const REST = 0.12; // metres the middle of a lying body sits above the ground
const SLIDE = 5.5; // m/s² friction sliding along the ground
const BOUNCE = 0.3; // share of the downward speed kept on hitting the ground
const SPIN_DAMP = 4; // per second, on the ground
const LIMB_SPRING = 40;
const LIMB_DAMP = 7;
const STILL = 0.15;
export const LIMBS = 6; // left leg, right leg, torso, left arm, right arm, head

export type Limb = { angle: number; vel: number; target: number };
export type Ragdoll = {
  /** Lifted onto the ground where it was made (made at height 0): once, even if the first steps are paused. */
  lifted?: boolean;
  x: number;
  /** Height of the middle of the body. */
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Which way the body lies (0 north, positive turns left). */
  heading: number;
  /** Tipped over: 0 upright, ±π/2 flat on its front or back. */
  pitch: number;
  pitchRate: number;
  /** Rolled onto its side. */
  roll: number;
  rollRate: number;
  limbs: Limb[];
  settled: boolean;
  seed: number;
  flailIn: number;
};

function rand(r: Ragdoll): number {
  r.seed = (Math.imul(r.seed, 1664525) + 1013904223) >>> 0;
  return r.seed / 4294967296;
}

/** A body at (x, y, z) hit with `blow` m/s (y upwards); `seed` makes the same hit land the same way. */
export function newRagdoll(x: number, y: number, z: number, blow: { x: number; y: number; z: number }, seed: number): Ragdoll {
  const speed = Math.hypot(blow.x, blow.z);
  const r: Ragdoll = {
    x, y: y + 0.9, z,
    vx: blow.x, vy: blow.y, vz: blow.z,
    heading: Math.atan2(-blow.x, -blow.z) + Math.PI, // knocked off its feet backwards along the blow
    pitch: 0,
    pitchRate: 0,
    roll: 0,
    rollRate: 0,
    limbs: [],
    settled: false,
    seed: (seed * 2654435761) >>> 0 || 1,
    flailIn: 0,
  };
  r.pitchRate = -(2 + speed * 0.6) * (0.7 + rand(r) * 0.6);
  r.rollRate = (rand(r) - 0.5) * speed * 0.5;
  r.limbs = Array.from({ length: LIMBS }, () => ({ angle: 0, vel: (rand(r) - 0.5) * speed, target: (rand(r) - 0.5) * 2.4 }));
  return r;
}

/** Move a ragdoll on by `dt` seconds over `ground`. */
export function stepRagdoll(r: Ragdoll, dt: number, ground: (x: number, z: number) => number): void {
  if (r.settled) return;
  const floor = ground(r.x, r.z) + REST;
  const onGround = r.y <= floor + 1e-3;
  if (!onGround) {
    r.vy -= GRAVITY * dt;
  } else {
    // sliding along the ground, slowing, spin dying away
    const s = Math.hypot(r.vx, r.vz);
    const slow = Math.min(s, SLIDE * dt);
    if (s > 0) {
      r.vx -= (r.vx / s) * slow;
      r.vz -= (r.vz / s) * slow;
    }
    const k = Math.max(0, 1 - SPIN_DAMP * dt);
    r.pitchRate *= k;
    r.rollRate *= k;
    // fall the rest of the way flat, front or back, whichever is nearer
    const flat = r.pitch >= 0 ? Math.PI / 2 : -Math.PI / 2;
    r.pitch += (flat - r.pitch) * Math.min(1, 6 * dt);
    r.roll += (Math.round(r.roll / Math.PI) * Math.PI - r.roll) * Math.min(1, 4 * dt);
  }
  r.x += r.vx * dt;
  r.z += r.vz * dt;
  r.y += r.vy * dt;
  r.pitch += r.pitchRate * dt;
  r.roll += r.rollRate * dt;
  const under = ground(r.x, r.z) + REST;
  if (r.y < under) {
    r.y = under;
    r.vy = r.vy < -2 ? -r.vy * BOUNCE : 0;
  }
  // arms and legs on springs: flailing while it flies about, then left where they fall
  const moving = Math.hypot(r.vx, r.vy, r.vz);
  r.flailIn -= dt;
  if (moving > 2 && r.flailIn <= 0) {
    r.flailIn = 0.15 + rand(r) * 0.2;
    for (const l of r.limbs) l.target = (rand(r) - 0.5) * 2.6;
  }
  for (const l of r.limbs) {
    l.vel += (LIMB_SPRING * (l.target - l.angle) - LIMB_DAMP * l.vel) * dt;
    l.angle += l.vel * dt;
  }
  // wrap the tumble so a flat body reads as flat
  while (r.pitch > Math.PI) r.pitch -= Math.PI * 2;
  while (r.pitch < -Math.PI) r.pitch += Math.PI * 2;
  const resting = r.y <= under + 1e-3 && moving < STILL && Math.abs(r.pitchRate) < 0.2 && Math.abs(Math.abs(r.pitch) - Math.PI / 2) < 0.05;
  if (resting) {
    r.vx = r.vy = r.vz = 0;
    r.settled = true;
  }
}
