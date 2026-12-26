import { newRagdoll } from "./ragdoll";
import { type Pedestrian, type WalkGraph, draw, nearestNode, pedestrianPose } from "./pedestrians";

/** A pedestrian who can be hurt, frightened, angered, or is a police officer. */
export type Actor = Pedestrian & {
  health: number;
  /** flee: running from you; fight: coming at you with fists; chase: police after you. */
  mood?: "flee" | "fight" | "chase";
  /** Seconds until a frightened or angry pedestrian calms down. */
  moodLeft?: number;
  police?: boolean;
  service?: "army" | "raf";
  post?: {x:number;z:number};
  /** Time (s) when they can next punch or shoot. */
  readyAt?: number;
};

/** The person being chased, punched and shot at. */
export type Player = { x: number; z: number; health: number; wantedLevel: number };

export type CombatEvent = { kind: "punch" | "shot"; x: number; z: number; toX: number; toZ: number; hit: boolean };

const RUN = 4.5; // m/s, fleeing
const CHARGE = 4; // m/s, coming at you
const POLICE_RUN = 5;
const PUNCH_REACH = 1.3;
const PUNCH_DAMAGE = 8;
const PUNCH_EVERY = 1;
const SHOT_RANGE = 35;
const SHOT_EVERY = 1.2;
const SHOT_DAMAGE = 12;
const SHOT_ACCURACY = 0.45;
const POLICE_STANDOFF = 12; // metres police keep when they can shoot
const SIGHT_RANGE = 80; // metres: further off, an officer can't see you whatever's between
const FLEE_TIME = 20;
const FIGHT_TIME = 25;
const GIVE_UP = 60; // metres: an angry pedestrian gives up beyond this
const KNOCKED_OUT = 25; // seconds before someone knocked out is back, elsewhere
const RESPAWN_AWAY = 120; // metres from the player that the recovered reappear
const TOUGH = 0.25; // share of pedestrians who fight back

export function newPlayer(x: number, z: number): Player {
  return { x, z, health: 100, wantedLevel: 0 };
}

/** Take `amount` of health; at none they are knocked out. Returns whether that happened. */
export function damage(p: Actor, amount: number, from: { x: number; z: number }, graph: WalkGraph): boolean {
  if (p.down) return false;
  p.health = Math.max(0, p.health - amount);
  if (p.health > 0) return false;
  const at = pedestrianPose(p, graph);
  // knocked off their feet away from whoever hit them
  const dx = at.x - from.x;
  const dz = at.z - from.z;
  const d = Math.hypot(dx, dz) || 1;
  const blow = Math.min(4, 1.5 + amount * 0.04);
  p.down = {
    x: at.x,
    z: at.z,
    heading: Math.atan2(-dx, -dz),
    elapsed: 0,
    lasts: Infinity,
    rag: newRagdoll(at.x, 0, at.z, { x: (dx / d) * blow, y: 1, z: (dz / d) * blow }, Math.round(at.x * 31 + at.z * 17)),
  };
  delete p.free;
  delete p.mood;
  return true;
}

/**
 * Something alarming happened at (x, z): everyone within `radius` who is on
 * their feet either runs or, for the tough ones, comes at you. `rand` gives
 * numbers in [0, 1).
 */
export function alarm(actors: Actor[], graph: WalkGraph, x: number, z: number, radius: number, rand: () => number): void {
  for (const p of actors) {
    if (p.down || p.police || p.mood === "fight") continue;
    const at = pedestrianPose(p, graph);
    if (Math.hypot(at.x - x, at.z - z) > radius) continue;
    if (rand() < TOUGH) {
      p.mood = "fight";
      p.moodLeft = FIGHT_TIME;
    } else {
      p.mood = "flee";
      p.moodLeft = FLEE_TIME;
    }
    p.free = { x: at.x, z: at.z, heading: at.heading };
  }
}

/** Police officers placed on the network out of sight, 45 m to 120 m from (x, z) where possible. */
export function spawnPolice(graph: WalkGraph, x: number, z: number, count: number, seed: number): Actor[] {
  if (count <= 0) return [];
  const pool: number[] = [];
  let nearest = Infinity;
  const distanceSq = (n: number) => (graph.x(n) - x) ** 2 + (graph.z(n) - z) ** 2;
  for (let n = 0; n < graph.count; n++) {
    const d = distanceSq(n);
    if (d >= nearest && (d < 45 ** 2 || d > 120 ** 2)) continue;
    if (!graph.neighbours(n).length) continue;
    nearest = Math.min(nearest, d);
    if (d >= 45 ** 2 && d <= 120 ** 2) pool.push(n);
  }
  // Off the network, collect only the nearest paths. Large regions exceed the
  // native JS argument limit if all node distances are spread into Math.min.
  if (!pool.length && Number.isFinite(nearest)) {
    const limit = (Math.sqrt(nearest) + 200) ** 2;
    for (let n = 0; n < graph.count; n++) {
      if (distanceSq(n) <= limit && graph.neighbours(n).length) pool.push(n);
    }
  }
  if (!pool.length) return [];
  const out: Actor[] = [];
  let s = seed | 0;
  let r: number;
  for (let k = 0; k < count; k++) {
    [r, s] = draw(s);
    const n = pool[Math.floor(r * pool.length)];
    out.push({
      from: n,
      to: graph.neighbours(n)[0],
      t: 0,
      speed: 1.4,
      seed: s ^ (k + 1),
      health: 100,
      police: true,
      mood: "chase",
      free: { x: graph.x(n), z: graph.z(n), heading: 0 },
    });
  }
  return out;
}

function moveTowards(p: Actor, x: number, z: number, speed: number, stopAt: number, dt: number, clear: (x: number, z: number) => { x: number; z: number }) {
  const f = p.free!;
  const dx = x - f.x;
  const dz = z - f.z;
  const d = Math.hypot(dx, dz);
  f.heading = Math.atan2(-dx, -dz);
  if (d <= stopAt) return d;
  const step = Math.min(speed * dt, d - stopAt);
  const to = clear(f.x + (dx / d) * step, f.z + (dz / d) * step);
  f.x = to.x;
  f.z = to.z;
  return d - step;
}

/**
 * Advance everyone who is frightened, angry, a police officer or knocked out.
 * People walking calmly are left to stepPedestrians. `clear` keeps them out of
 * buildings, `canSee` says whether one point can see another, and `emit` hears
 * every punch thrown and shot fired at the player.
 */
export function stepBehaviour(
  actors: Actor[],
  graph: WalkGraph,
  player: Player,
  dt: number,
  now: number,
  clear: (x: number, z: number) => { x: number; z: number },
  canSee: (x0: number, z0: number, x1: number, z1: number) => boolean,
  emit: (e: CombatEvent) => void,
): void {
  for (const p of actors) {
    if (p.down) {
      if (p.health <= 0 && p.down.elapsed >= KNOCKED_OUT) recover(p, graph, player);
      continue;
    }
    if (p.police) {
      stepPolice(p, player, dt, now, clear, canSee, emit);
      continue;
    }
    if (!p.mood || !p.free) continue;
    p.moodLeft = (p.moodLeft ?? 0) - dt;
    const f = p.free;
    if (p.mood === "flee") {
      const dx = f.x - player.x;
      const dz = f.z - player.z;
      const d = Math.hypot(dx, dz) || 1;
      moveTowards(p, f.x + (dx / d) * 10, f.z + (dz / d) * 10, RUN, 0, dt, clear);
    } else {
      const d = moveTowards(p, player.x, player.z, CHARGE, PUNCH_REACH * 0.8, dt, clear);
      if (d <= PUNCH_REACH && now >= (p.readyAt ?? 0)) {
        p.readyAt = now + PUNCH_EVERY;
        player.health = Math.max(0, player.health - PUNCH_DAMAGE);
        emit({ kind: "punch", x: f.x, z: f.z, toX: player.x, toZ: player.z, hit: true });
      }
      if (d > GIVE_UP) p.moodLeft = 0;
    }
    if (p.moodLeft <= 0) calmDown(p, graph);
  }
}

function stepPolice(
  p: Actor,
  player: Player,
  dt: number,
  now: number,
  clear: (x: number, z: number) => { x: number; z: number },
  canSee: (x0: number, z0: number, x1: number, z1: number) => boolean,
  emit: (e: CombatEvent) => void,
): void {
  const f = p.free!;
  if (player.wantedLevel === 0) {
    if (p.post) {
      const x = p.post.x + Math.sin(now * .28 + p.seed) * 5;
      moveTowards(p, x, p.post.z, 1.3, .3, dt, clear);
      return;
    }
    // stood down: walk off
    const dx = f.x - player.x;
    const dz = f.z - player.z;
    const d = Math.hypot(dx, dz) || 1;
    moveTowards(p, f.x + (dx / d) * 10, f.z + (dz / d) * 10, 1.4, 0, dt, clear);
    return;
  }
  const armed = player.wantedLevel >= 2;
  // only near enough to see you is worth the (costly) line-of-sight check
  const sees = Math.hypot(f.x - player.x, f.z - player.z) <= SIGHT_RANGE && canSee(f.x, f.z, player.x, player.z);
  const stop = armed && sees ? POLICE_STANDOFF : PUNCH_REACH * 0.8;
  const d = moveTowards(p, player.x, player.z, POLICE_RUN, stop, dt, clear);
  if (now < (p.readyAt ?? 0)) return;
  if (armed && sees && d <= SHOT_RANGE) {
    p.readyAt = now + SHOT_EVERY * (p.service ? 0.7 : 1);
    let r: number;
    [r, p.seed] = draw(p.seed);
    const hit = r < SHOT_ACCURACY;
    if (hit) player.health = Math.max(0, player.health - SHOT_DAMAGE);
    emit({ kind: "shot", x: f.x, z: f.z, toX: player.x, toZ: player.z, hit });
  } else if (!armed && d <= PUNCH_REACH) {
    p.readyAt = now + PUNCH_EVERY;
    player.health = Math.max(0, player.health - PUNCH_DAMAGE / 2);
    emit({ kind: "punch", x: f.x, z: f.z, toX: player.x, toZ: player.z, hit: true });
  }
}

function calmDown(p: Actor, graph: WalkGraph): void {
  const f = p.free;
  delete p.mood;
  delete p.moodLeft;
  if (!f) return;
  const n = nearestNode(graph, f.x, f.z);
  if (n !== undefined) {
    p.from = n;
    p.to = graph.neighbours(n)[0];
    p.t = 0;
  }
  p.shown = { x: f.x, z: f.z }; // they walk back to the path from where they are
  delete p.free;
}

function recover(p: Actor, graph: WalkGraph, player: Player): void {
  let r: number;
  for (let tries = 0; tries < 50; tries++) {
    [r, p.seed] = draw(p.seed);
    const n = Math.floor(r * graph.count);
    if (graph.neighbours(n).length === 0) continue;
    if (Math.hypot(graph.x(n) - player.x, graph.z(n) - player.z) < RESPAWN_AWAY && tries < 49) continue;
    p.from = n;
    p.to = graph.neighbours(n)[0];
    p.t = 0;
    break;
  }
  p.health = 100;
  delete p.down;
  delete p.shown;
  delete p.mood;
  // an officer is never on the paths: he gets up where he's put, standing (without a place, stepPolice fails)
  if (p.police) p.free = { x: graph.x(p.from), z: graph.z(p.from), heading: 0 };
  else delete p.free;
}
