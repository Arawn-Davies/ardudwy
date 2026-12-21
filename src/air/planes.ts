import { region } from "../region/active";
import type { Circuit } from "../region/api";
import { AIRCRAFT, type AircraftKind } from "./types";

/**
 * Aircraft from the region's airfield (light aircraft mostly, now and then an airliner): they take off, fly a
 * circuit over the town and out, and come back to land. One flight in a
 * hundred is different: it dives on wherever you are.
 */

/** The region's airfield, in world metres (its runway's heading; airport.ts sets it from the built airfield):
 * where a new game starts if the region has none. */
export const AIRFIELD = { ...(region().airfield?.at ?? { x: region().start.x, z: region().start.z, heading: 0 }) };
/** A circuit laid round an airfield at `at` as Llanbedr's is round it: for a region with an airfield but no circuit
 * of its own. */
const circuitRound = (at: { x: number; z: number }): Circuit => ({
  over: { x: [at.x + 380, at.x + 1380], z: [at.z - 5740, at.z - 4740] },
  out: { x: [at.x - 3020, at.x - 1020], z: [at.z - 8340, at.z - 4340] },
  roundX: [at.x - 1520, at.x - 520],
});

/**
 * A flight's waypoints from the airfield at `at` (`rand` in [0, 1)): over the town, out (over the sea), round at the
 * far end, the final approach, and down. The region's own `circuit` is in world metres, a jet's widened about the
 * origin (as Llanbedr's always was); without one, a circuit round the airfield, a jet's widened about the airfield.
 */
export function circuitPoints(circuit: Circuit | undefined, at: { x: number; z: number; heading: number }, jet: boolean, rand: () => number): { x: number; z: number }[] {
  const r = (lo: number, hi: number) => lo + rand() * (hi - lo);
  const c = circuit ?? circuitRound(at);
  const about = circuit ? { x: 0, z: 0 } : at;
  // the jets fly a far wider circuit (they turn much more slowly), with a long final approach
  const wide = jet ? 3 : 1;
  const final = jet ? 9000 : 2500;
  const widen = (x: number, z: number) => ({ x: about.x + (x - about.x) * wide, z: about.z + (z - about.z) * wide });
  return [
    widen(r(...c.over.x), r(...c.over.z)), // over the town (or further, for a jet)
    widen(r(...c.out.x), r(...c.out.z)), // out (over the sea)
    { x: widen(r(...c.roundX), 0).x, z: at.z + final + r(1000, 3000) }, // round to the far end
    { x: at.x - Math.sin(at.heading) * -final, z: at.z + Math.cos(at.heading) * final }, // final approach
    { x: at.x, z: at.z },
  ];
}
export const CRASH_CHANCE = 0.01;

// cruise, climb, turn and height by kind: see types.ts
const DIVE = 25; // m/s down when coming for you
const ARRIVE = 120; // metres from a waypoint counts as reaching it (more for a wide-turning jet)
const HIT = 12; // metres from you counts as hitting you

export type Plane = {
  kind: AircraftKind;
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
/** Which kind a flight is: mostly light aircraft, a quarter twin-jets, a sixth wide-bodies. */
export function flightKind(r: number): AircraftKind {
  return r < 0.6 ? "light" : r < 0.85 ? "twinjet" : "trijet";
}

/** A new flight starting on the runway; `rand` gives numbers in [0, 1). */
export function newFlight(seed: number, rand: () => number, kind: AircraftKind = flightKind(rand())): Plane {
  const crash = rand() < CRASH_CHANCE;
  const route = circuitPoints(region().airfield?.circuit, AIRFIELD, kind !== "light", rand);
  void seed;
  return { kind, x: AIRFIELD.x, y: 0, z: AIRFIELD.z, heading: AIRFIELD.heading, speed: 0, phase: "roll", route, leg: 0, crash };
}

function steerTowards(p: Plane, x: number, z: number, dt: number) {
  const TURN = AIRCRAFT[p.kind].turn;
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
  const type = AIRCRAFT[p.kind];
  const CRUISE = type.cruise, LIFT_OFF = type.liftOff, CLIMB = type.climb, CRUISE_HEIGHT = type.cruiseHeight;
  const ROLL_ACCEL = type.thrust * 0.9;
  // within a whole turning circle: any less and a waypoint inside the circle a jet's turning on is never
  // reached (it circles it for ever, taking up a flight)
  const arrive = Math.max(ARRIVE, p.speed / type.turn);

  if (p.phase === "roll") {
    p.speed = Math.min(CRUISE, p.speed + ROLL_ACCEL * dt);
    p.y = ground;
    move(p, dt);
    if (p.speed >= LIFT_OFF) p.phase = "fly";
    return undefined;
  }

  if (p.phase === "dive") {
    steerTowards(p, player.x, player.z, dt * 3);
    p.speed = Math.min(Math.max(70, CRUISE), p.speed + 5 * dt);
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
  // (on the approach it slows, below: the engines don't fight it, or a jet lands at cruising speed)
  if (p.phase !== "approach") p.speed = Math.min(CRUISE, p.speed + ROLL_ACCEL * dt);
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
  if (Math.hypot(target.x - p.x, target.z - p.z) < (last ? ARRIVE * 2 : arrive)) {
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
