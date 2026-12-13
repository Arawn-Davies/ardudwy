/**
 * Light aircraft from Llanbedr airfield: they take off northwards, fly a
 * circuit over Harlech and the bay, and come back to land. One flight in a
 * hundred is different: it dives on wherever you are.
 */

/** Llanbedr airfield, about 5 km south of the castle, in world metres; runway roughly 350 degrees. */
export const AIRFIELD = { x: -980, z: 5340, heading: 0.17 };
export const CRASH_CHANCE = 0.01;

const CRUISE = 48; // m/s, about 95 knots
const ROLL_ACCEL = 4; // m/s² on the runway
const LIFT_OFF = 30; // m/s
const CLIMB = 6; // m/s
const DIVE = 25; // m/s down when coming for you
const TURN = 0.22; // rad/s
const CRUISE_HEIGHT = 300; // metres above sea level
const ARRIVE = 120; // metres from a waypoint counts as reaching it
const HIT = 12; // metres from you counts as hitting you

export type Plane = {
  x: number;
  y: number;
  z: number;
  /** 0 north, positive turns left. */
  heading: number;
  speed: number;
  phase: "roll" | "fly" | "approach" | "landed" | "dive" | "wreck";
  route: { x: number; z: number }[];
  leg: number;
  crash: boolean;
};

/** A new flight starting on the runway; `rand` gives numbers in [0, 1). */
export function newFlight(seed: number, rand: () => number): Plane {
  const crash = rand() < CRASH_CHANCE;
  const r = (lo: number, hi: number) => lo + rand() * (hi - lo);
  const route = [
    { x: r(-600, 400), z: r(-400, 600) }, // over the town
    { x: r(-4000, -2000), z: r(-3000, 1000) }, // out over the bay
    { x: r(-2500, -1500), z: r(4000, 6000) }, // back down the coast
    { x: AIRFIELD.x - Math.sin(AIRFIELD.heading) * -2500, z: AIRFIELD.z + Math.cos(AIRFIELD.heading) * 2500 }, // final approach, from the south
    { x: AIRFIELD.x, z: AIRFIELD.z },
  ];
  void seed;
  return { x: AIRFIELD.x, y: 0, z: AIRFIELD.z, heading: AIRFIELD.heading, speed: 0, phase: "roll", route, leg: 0, crash };
}

function steerTowards(p: Plane, x: number, z: number, dt: number) {
  const want = Math.atan2(-(x - p.x), -(z - p.z));
  let d = want - p.heading;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  p.heading += Math.max(-TURN * dt, Math.min(TURN * dt, d));
}

function move(p: Plane, dt: number) {
  p.x += -Math.sin(p.heading) * p.speed * dt;
  p.z += -Math.cos(p.heading) * p.speed * dt;
}

/**
 * Advance a plane `dt` seconds. Returns "crash" when it hits you or the
 * ground, "landed" when it is back on the runway, otherwise nothing.
 */
export function stepPlane(
  p: Plane,
  dt: number,
  player: { x: number; y: number; z: number },
  groundHeight: (x: number, z: number) => number,
): "crash" | "landed" | undefined {
  if (p.phase === "landed" || p.phase === "wreck") return undefined;
  const ground = groundHeight(p.x, p.z);

  if (p.phase === "roll") {
    p.speed = Math.min(CRUISE, p.speed + ROLL_ACCEL * dt);
    p.y = ground;
    move(p, dt);
    if (p.speed >= LIFT_OFF) p.phase = "fly";
    return undefined;
  }

  if (p.phase === "dive") {
    steerTowards(p, player.x, player.z, dt * 3);
    p.speed = Math.min(70, p.speed + 5 * dt);
    const flat = Math.hypot(player.x - p.x, player.z - p.z);
    const drop = Math.max(0, p.y - player.y);
    // come down so as to arrive at your height as it reaches you
    p.y -= Math.min(drop, Math.max(DIVE * dt * 0.3, (drop / Math.max(flat, 1)) * p.speed * dt));
    move(p, dt);
    if (Math.hypot(player.x - p.x, player.z - p.z, player.y - p.y) < HIT) {
      p.phase = "wreck";
      return "crash";
    }
    if (p.y <= groundHeight(p.x, p.z)) {
      p.phase = "wreck";
      return "crash";
    }
    return undefined;
  }

  // flying the route
  const target = p.route[p.leg];
  steerTowards(p, target.x, target.z, dt);
  p.speed = Math.min(CRUISE, p.speed + ROLL_ACCEL * dt);
  const last = p.leg >= p.route.length - 1;
  const want = p.phase === "approach" ? ground : Math.max(ground + 150, CRUISE_HEIGHT);
  if (p.phase === "approach") {
    const dist = Math.hypot(target.x - p.x, target.z - p.z);
    const glide = (p.y - ground) / Math.max(dist / p.speed, 1);
    p.y = Math.max(ground, p.y - glide * dt);
    p.speed = Math.max(LIFT_OFF, p.speed - 1.5 * dt);
  } else {
    p.y += Math.max(-CLIMB * dt, Math.min(CLIMB * dt, want - p.y));
  }
  move(p, dt);

  if (p.crash && p.leg >= 1 && p.y > 150) {
    p.phase = "dive"; // the one in a hundred: it comes for you
    return undefined;
  }
  if (Math.hypot(target.x - p.x, target.z - p.z) < ARRIVE) {
    if (last) {
      p.y = ground;
      p.phase = "landed";
      return "landed";
    }
    p.leg += 1;
    if (p.leg === p.route.length - 1) p.phase = "approach";
  }
  return undefined;
}
