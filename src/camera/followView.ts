/**
 * How the third-person camera follows you, as GTA V's: on foot and in a car, the web game's and the native games'
 * alike. The view is yours while you're turning it; left alone, it comes round behind you, never all at once.
 */

import * as THREE from "three";

/** Driving: seconds a look round holds before it settles back behind the car. */
export const HOLD = 1.6;
/** Driving: the furthest the camera falls behind the car's turning, radians. */
export const LAG_MOST = 0.4;
/** Driving: how the camera looks down when left alone. */
export const DRIVE_PITCH = -0.15;

const SWING = 6; // a second: how fast the camera comes round after the car
const SETTLE = 2.2; // a second: a look round going back
const MOVING = 1.5; // m/s: slower than this, a look round stays
const FAST = 32; // m/s: as far back and as wide as it goes
const BACK = 0.14, WIDE = 0.09; // that much further, and wider
const TILT = 0.55; // of the car's own pitch, on a hill

/** Driving: how far down on the car you can look (nearly overhead) and how far up (from low behind it), radians. */
const LOOK_DOWN = -1.35, LOOK_UP = 0.55;
export const driveTilt = (pitch: number) => Math.min(LOOK_UP, Math.max(LOOK_DOWN, pitch));

const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const ease = (rate: number, dt: number) => -Math.expm1(-rate * dt);

/** Behind a car, bike or motorbike. */
export function createDriveView() {
  let lag = 0, was: number | undefined;
  let round = 0, idle = HOLD, tilt = 0, fast = 0;
  return {
    /** In another car, or put somewhere: straight behind it. */
    reset() {
      was = undefined;
      lag = round = tilt = fast = 0;
      idle = HOLD;
    },
    /** You turn the view, by this much (0: up or down only). */
    look(by: number) {
      round = turnTo(0, round + by);
      idle = 0;
    },
    /**
     * This frame: where to look along (`yaw`; `pitch`, yours, settling; `tilt`, the hill's, to add to it), and how
     * many times as far `back` and as `wide` as usual. `rigid`: from your seat, turning with the car.
     */
    step(car: { heading: number; speed: number; slope: number }, pitch: number, dt: number, rigid = false) {
      const { heading } = car, speed = Math.abs(car.speed);
      // (the lag eased as the car turns: the same swing whatever the frame rate, and the short way round)
      const turned = was === undefined ? 0 : turnTo(was, heading);
      was = heading;
      const k = ease(SWING, dt);
      const drift = dt > 0 ? (turned * k) / (SWING * dt) : turned;
      lag = rigid ? 0 : Math.max(-LAG_MOST, Math.min(LAG_MOST, lag * (1 - k) + drift));
      if (idle >= HOLD && speed > MOVING) {
        const s = ease(SETTLE, dt);
        round -= round * s;
        if (!rigid) pitch += (DRIVE_PITCH - pitch) * s;
      }
      idle += dt;
      tilt += ((rigid ? 0 : car.slope * TILT) - tilt) * ease(3, dt);
      fast += (Math.min(1, speed / FAST) - fast) * ease(1.8, dt);
      return { yaw: heading - lag + round, pitch, tilt, back: 1 + BACK * fast, wide: 1 + WIDE * fast };
    },
  };
}

const ROUND = 1.45; // radians: flying, as far over or under the aircraft as the camera goes

/** Flying: the camera behind the aircraft, turned right round it, over it and under it as you look about. */
export function createFlightView() {
  let round = 0, tip = 0, idle = HOLD;
  const up = new THREE.Vector3(), across = new THREE.Vector3();
  return {
    /** In another aircraft: straight behind it. */
    reset() {
      round = tip = 0;
      idle = HOLD;
    },
    /** You turn the view, by this much (left positive) and this much up. */
    look(by: number, lift: number) {
      round = turnTo(0, round + by);
      tip = Math.min(ROUND, Math.max(-ROUND, tip + lift));
      idle = 0;
    },
    /** Which way to look, given the way its `nose` points and the camera's `roof` (flight.ts chaseUp); `still`: a look round stays. */
    step(nose: THREE.Vector3, roof: THREE.Vector3, dt: number, still = false): THREE.Vector3 {
      if (idle >= HOLD && !still) {
        const s = ease(SETTLE, dt);
        round -= round * s;
        tip -= tip * s;
      }
      idle += dt;
      const out = nose.clone().normalize();
      if (Math.abs(round) + Math.abs(tip) < 1e-4) return out;
      up.copy(roof).addScaledVector(out, -roof.dot(out)).normalize();
      out.applyAxisAngle(up, round);
      return out.applyAxisAngle(across.crossVectors(out, up).normalize(), tip);
    },
  };
}

const WAIT = 0.9; // seconds without a look before the view drifts round behind you, on foot
const DRIFT = 0.55; // radians a second, walking straight to one side

/** On foot: you move as the camera looks (right is its right); it only comes round behind you if you leave it. */
export function createWalkView() {
  let idle = 0, going = 0;
  return {
    /** You turn the view. */
    look() {
      idle = going = 0;
    },
    /** The turn to add to the view's yaw this frame, moving `right` and `forward` of it (-1 to 1 each). */
    step(right: number, forward: number, dt: number): number {
      const l = Math.hypot(right, forward);
      const side = l > 0.05 ? (right / l) * Math.min(1, l) * (forward < 0 ? 0.4 : 1) : 0;
      if (Math.abs(side) < 1e-6) {
        going = 0;
        return 0;
      }
      idle += dt;
      if (idle < WAIT) return 0;
      going += (1 - going) * ease(2.5, dt);
      return -side * DRIFT * going * dt;
    },
  };
}

/**
 * What the camera follows: you, a moment ago. `level` and `up` are how fast it catches up along the ground and in
 * height (a second), never more than `most` and `mostUp` behind; over kerbs, steps and bumps it glides.
 */
export function createTrail(level: number, up: number, most: number, mostUp: number) {
  let at: { x: number; y: number; z: number } | undefined;
  return {
    reset() {
      at = undefined;
    },
    step(p: { x: number; y: number; z: number }, dt: number): { x: number; y: number; z: number } {
      // (put somewhere else: there at once)
      if (!at || Math.hypot(p.x - at.x, p.z - at.z) > 4 || Math.abs(p.y - at.y) > 4) return { ...(at = { x: p.x, y: p.y, z: p.z }) };
      const k = 1 - ease(level, dt);
      let dx = (at.x - p.x) * k, dz = (at.z - p.z) * k;
      const d = Math.hypot(dx, dz);
      if (d > most) {
        dx *= most / d;
        dz *= most / d;
      }
      const dy = Math.max(-mostUp, Math.min(mostUp, (at.y - p.y) * (1 - ease(up, dt))));
      at = { x: p.x + dx, y: p.y + dy, z: p.z + dz };
      return { ...at };
    },
  };
}
/** The trails: on foot, and behind a car (level with it: at speed it's `back` that opens the gap). */
export const walkTrail = () => createTrail(16, 9, 0.35, 0.45);
export const driveTrail = () => createTrail(60, 9, 0.5, 0.45);
/** On foot, the camera sits this much of the aiming view's shoulder to your right when you aren't aiming. */
export const SHOULDER_REST = 0.4;
