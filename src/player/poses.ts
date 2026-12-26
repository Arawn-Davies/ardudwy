/**
 * How your body is held off your feet: falling, tumbling, getting up, under a jetpack. A pose is a list of numbers,
 * so one eases into the next; the figure takes it with `body` (npc/human.ts).
 */

/**
 * `lean` the whole body tipped about its hips (forward, face down, is -π/2; on round, a forward roll); `roll` onto its
 * side; `hips` their height off the ground (0.9 stood up). Then `bend`, the back curled forward (negative), and `nod`,
 * the head's own. Each arm: forward, out to its side, the elbow bent forward, and bent up; each leg: forward, out, the
 * knee bent (negative), the ankle. Radians, metres.
 */
export const POSE = { lean: 0, roll: 1, hips: 2, bend: 3, nod: 4, arms: [5, 9], legs: [13, 17] } as const;
export const POSE_SIZE = 21;
export type BodyPose = number[];

type Limb = [number, number, number, number];
const pose = (lean: number, roll: number, hips: number, bend: number, nod: number, left: Limb, right: Limb, leftLeg: Limb, rightLeg: Limb): BodyPose => [lean, roll, hips, bend, nod, ...left, ...right, ...leftLeg, ...rightLeg];
const { sin, cos, PI, min, max } = Math;

export const STANDING = pose(0, 0, 0.9, 0, 0, [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]);

/** A jump, or a step off a wall: going up (`vy` positive) a knee drawn up, coming down the legs reaching for the ground. */
export function hop(vy: number): BodyPose {
  const up = max(-1, min(1, vy / 5)), a = 0.5 + 0.5 * up;
  return pose(-0.08 * a, 0, 0.9, -0.12, 0.08, [0.5 * a, 0.35, 0.7, 0], [-0.35 * a, 0.35, 0.8, 0], [0.25 + 0.75 * a, 0.06, -0.45 - 0.9 * a, 0], [0.2 - 0.35 * a, 0.06, -0.35 - 0.35 * a, -0.2]);
}

/** Dropping, and not meaning to: arms going round, legs running on nothing. */
export function flail(t: number): BodyPose {
  const a = t * 8.2, b = t * 6.7;
  return pose(-0.22 + 0.14 * sin(t * 2.3), 0.12 * sin(t * 3.1), 0.9, -0.1 + 0.1 * sin(b), 0.25,
    [1.5 + 1.1 * sin(a), 0.9 + 0.35 * cos(a), 0.5 + 0.3 * sin(b), 0.2], [1.5 + 1.1 * sin(a + 2.4), 0.9 + 0.35 * cos(a + 2.4), 0.5 + 0.3 * cos(b), 0.2],
    [0.35 + 0.65 * sin(b), 0.12, -0.75 - 0.45 * cos(b), -0.3], [0.35 + 0.65 * sin(b + PI), 0.12, -0.75 - 0.45 * cos(b + PI), -0.3]);
}

/** Free fall: belly down on the air, arms and legs out, tipping the way you steer (`ahead`, `side`, -1 to 1). */
export function spread(t: number, ahead: number, side: number): BodyPose {
  const w = sin(t * 5.3), v = sin(t * 7.1 + 1), s = sin(t * 1.4);
  const back = 0.28 * max(0, ahead); // (going ahead, arms swept back, legs straighter)
  return pose(-1.45 - 0.35 * ahead + 0.05 * s, -0.4 * side + 0.05 * sin(t * 1.9), 0.9, 0.14, 0.45,
    [-0.12 + 0.05 * w - back, 1.35 - 2 * back + 0.05 * v, 0.1, 0.95 - 2 * back + 0.07 * w], [-0.12 + 0.05 * v - back, 1.35 - 2 * back + 0.05 * w, 0.1, 0.95 - 2 * back + 0.07 * v],
    [-0.18 + 0.05 * v, 0.42 - back, -0.75 + 2 * back + 0.08 * w, -0.7], [-0.18 + 0.05 * w, 0.42 - back, -0.75 + 2 * back + 0.08 * v, -0.7]);
}

/** Rolled up small, `turned` radians into a forward roll; `loose` (0 to 1) flung about by the speed of it. */
export function tuck(turned: number, loose: number, t: number): BodyPose {
  const a = sin(t * 13), b = sin(t * 11 + 2), k = 1 - 0.45 * loose;
  return pose(-turned, 0.35 * loose * sin(t * 5), 0.47 + 0.12 * loose, -0.38 * k, -0.6 * k,
    [1.5 * k + 0.9 * loose * a, 0.25 + 0.8 * loose * (0.5 + 0.5 * b), 1.3 * k, 0], [1.5 * k + 0.9 * loose * b, 0.25 + 0.8 * loose * (0.5 - 0.5 * a), 1.3 * k, 0],
    [1.85 * k + 0.5 * loose * b, 0.12 + 0.2 * loose, -2.05 * k - 0.4 * loose * (0.5 + 0.5 * a), 0.1], [1.85 * k + 0.5 * loose * a, 0.12 + 0.2 * loose, -2.05 * k - 0.4 * loose * (0.5 + 0.5 * b), 0.1]);
}

/** Down on your knees' bend, `k` of the way (0 stood, 1 deep), the feet flat under you. */
export function crouch(k: number): BodyPose {
  const a = 1.05 * k;
  return pose(0, 0, 0.9 * cos(a), -0.34 * k, 0.12 * k, [0.55 * k, 0.3 * k, 0.5 * k, 0], [0.35 * k, 0.35 * k, 0.6 * k, 0], [a, 0.05 * k, -2 * a, a], [a, 0.05 * k, -2 * a, a]);
}

/** Face down on the ground. */
export const LYING = pose(-PI / 2, 0, 0.15, 0, 0.2, [-0.08, 1.05, 0, 1.25], [-0.08, 0.85, 0, 1.45], [0, 0.16, -0.05, -1.1], [0.12, 0.2, -0.3, -1.1]);
/** Up on hands and knees. */
export const KNEELING = pose(-1.2, 0, 0.47, 0, 0.4, [1.25, 0.12, 0.12, 0], [1.25, 0.12, 0.12, 0], [1.2, 0.08, -1.55, -0.9], [1.2, 0.08, -1.55, -0.9]);

/** Under a jetpack: hanging from its straps, hands on its grips, leaning the way you go (`ahead`, `side` -1 to 1). */
export function jetting(t: number, ahead: number, side: number): BodyPose {
  const s = sin(t * 2.1), v = sin(t * 2.9 + 1);
  return pose(-0.1 - 0.75 * ahead, -0.35 * side, 0.9, 0.04, 0.1 + 0.45 * max(0, ahead), [0.3, 0.2, 1.15, 0], [0.3, 0.2, 1.15, 0],
    [0.12 - 0.3 * ahead + 0.07 * s, 0.07, -0.4 - 0.12 * v, -0.5], [-0.05 - 0.3 * ahead + 0.07 * v, 0.07, -0.55 - 0.12 * s, -0.5]);
}

/** Part of the way, `k`, from one pose to another. */
export const between = (a: BodyPose, b: BodyPose, k: number): BodyPose => a.map((v, i) => v + (b[i] - v) * k);

/** How high the hips are with a pose lying, rolling or knelt on the ground: whatever's lowest just touching it. */
export function hipsOver(p: BodyPose): number {
  const l = p[POSE.lean], c = cos(l), s = sin(l), side = cos(p[POSE.roll]);
  let low = 0.14; // (the hips themselves)
  // (each point up from the hips and back from them, and how thick you are there)
  const touch = (y: number, z: number, thick: number) => (low = max(low, thick - (y * side * c - z * s)));
  const b = p[POSE.bend];
  const up = (y: number, z = 0) => [y * cos(b) - z * sin(b), y * sin(b) + z * cos(b)];
  const [ny, nz] = up(0.57);
  touch(ny, nz, 0.13);
  const [hy, hz] = up(0.62);
  touch(hy + 0.13 * cos(b + p[POSE.nod]), hz + 0.13 * sin(b + p[POSE.nod]), 0.12);
  for (const at of POSE.arms) {
    const a = p[at] + b, out = cos(p[at + 1]), q = a + p[at + 2], bent = cos(p[at + 1] + p[at + 3]);
    const ey = ny - 0.32 * out * cos(a), ez = nz - 0.32 * sin(a) * out;
    touch(ey, ez, 0.05);
    touch(ey - 0.32 * bent * cos(q), ez - 0.32 * sin(q) * bent, 0.03);
  }
  for (const at of POSE.legs) {
    const a = p[at], q = a + p[at + 2], f = q + p[at + 3];
    const ky = -0.45 * cos(a), kz = -0.45 * sin(a);
    touch(ky, kz, 0.06);
    const ay = ky - 0.35 * cos(q), az = kz - 0.35 * sin(q);
    for (const [y, z] of [[-0.1, 0.07], [-0.1, -0.18]]) touch(ay + y * cos(f) - z * sin(f), az + y * sin(f) + z * cos(f), 0);
  }
  return low;
}

/** Knees give way, one shoulder leads the fall, then the limbs settle on impact. */
export function collapse(from: BodyPose, seconds: number): BodyPose {
  const ease = (t: number) => {
    const k = min(1, max(0, t));
    return k * k * (3 - 2 * k);
  };
  const lean = from[POSE.lean];
  const angle = Math.atan2(sin(lean), cos(lean));
  const low = Math.abs(angle) > 0.85 || from[POSE.hips] < 0.55;
  let p: BodyPose;
  if (low) {
    // Finish an existing fall by the shortest rotation, even after several rolls.
    const delta = LYING[POSE.lean] - lean;
    const k = ease(seconds / 0.48);
    p = between(from, LYING, k);
    p[POSE.lean] = lean + Math.atan2(sin(delta), cos(delta)) * k;
  } else {
    const start = [...from];
    start[POSE.lean] = angle;
    p = between(start, KNEELING, ease(seconds / 0.61));
    p[POSE.roll] += 0.19 * sin(PI * min(1, seconds / 0.82));
    p[POSE.nod] -= 0.42 * sin(PI * min(1, seconds / 0.72));
    p[POSE.arms[1]] *= 0.55;
    const impact = between(p, LYING, ease((seconds - 0.46) / 0.39));
    for (const arm of POSE.arms) {
      const k = ease((seconds - (arm === 5 ? 0.48 : 0.56)) / 0.51);
      for (let i = arm; i < arm + 4; i++) impact[i] = p[i] + (LYING[i] - p[i]) * k;
    }
    p = impact;
  }
  p[POSE.hips] = hipsOver(p);
  return p;
}
