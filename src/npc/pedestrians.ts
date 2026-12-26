import { batches, finish, type Job } from "../shared/slices";
import { type Ragdoll, newRagdoll, stepRagdoll } from "./ragdoll";
import type { Road } from "../world/roads";

/** Kinds of way people walk along. Main roads are left out. */
const WALKABLE = new Set([
  "residential", "unclassified", "living_street", "pedestrian", "service", "track",
  "cycleway", "bridleway", "footway", "steps", "path",
]); // prettier-ignore

/** Kinds of way found in the town itself, where people start out. */
const STREET = new Set(["residential", "living_street", "pedestrian", "footway", "steps", "service"]);

const BODY = 0.3; // metres: a pedestrian's radius
const FALL_TIME = 0.4; // seconds to go from upright to flat
const DOWN_TIME = 8; // seconds before someone knocked over gets up again
const CAR_REACH = 0.75; // metres: radius of each of the circles that stand in for the car's body
const CAR_SPAN = 0.98; // metres from the car's middle to its front and rear circles
const BUMP_SPEED = 0.5; // metres per second below which a car knocks no one over

const KERB = 0.4; // metres in from the edge of a footpath that people walk
const PAVEMENT = 0.8; // metres beyond the edge of a carriageway that people walk
const MAX_SIDE = 4;
/** Ways that carry cars: people walk beside them, not on them. */
const CARRIAGEWAY = new Set(["residential", "unclassified", "service", "track"]);
const CATCH_UP = 1.5; // metres per second faster than walking that someone moves to rejoin their way

/** People walking the streets and paths, of all the towns. */
export const PEDESTRIANS = 1400;
/** Metres within which they are drawn. */
export const PEDESTRIAN_RANGE = 500;

export type WalkGraph = {
  /** Number of points in the network. */
  count: number;
  find(x: number, z: number): number | undefined;
  neighbours(node: number): number[];
  x(node: number): number;
  z(node: number): number;
  /** Points on the town's own streets, pavements and steps. */
  streets: number[];
  /** How far to the right of the line between two neighbouring points people walk, metres. */
  side(a: number, b: number): number;
};

/** The network of streets and paths, joined wherever two ways share a point. */
/**
 * The walking network. `inside(x, z)` says whether a point is inside a building or the castle's walls: a
 * footpath's stretch through one is left out (the paths mapped across the castle's walls had people
 * walking through them; a street's pavements are kept, beside the houses as they are).
 */
/**
 * The walk network over `roads` (a path through a building's wall, by `inside`, isn't walked). With a `cache`, each
 * segment's "through a wall?" is kept by where it runs, so the network made again (a sector of the map come or
 * gone) asks it only of the new roads': the slow part, half a metre at a time along every path.
 */
export function buildWalkGraph(roads: Road[], inside?: (x: number, z: number) => boolean, cache?: Map<string, boolean>): WalkGraph {
  const through = (ax: number, az: number, bx: number, bz: number) => {
    if (!inside) return false;
    const key = cache ? `${ax},${az},${bx},${bz}` : "";
    const known = cache?.get(key);
    if (known !== undefined) return known;
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5));
    let blocked = false;
    for (let k = 1; k < steps && !blocked; k++) if (inside(ax + ((bx - ax) * k) / steps, az + ((bz - az) * k) / steps)) blocked = true;
    cache?.set(key, blocked);
    return blocked;
  };
  const xs: number[] = [];
  const zs: number[] = [];
  const ids = new Map<string, number>();
  const adj: number[][] = [];
  const sides = new Map<string, number>();
  const inTown = new Set<number>();
  const node = (x: number, z: number) => {
    const key = `${x},${z}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = xs.length;
      ids.set(key, id);
      xs.push(x);
      zs.push(z);
      adj.push([]);
    }
    return id;
  };
  for (const road of roads) {
    if (!WALKABLE.has(road.kind)) continue;
    let prev: number | undefined;
    for (let i = 0; i < road.points.length; i += 2) {
      const here = node(road.points[i], road.points[i + 1]);
      if (STREET.has(road.kind)) inTown.add(here);
      if (prev !== undefined && prev !== here && !CARRIAGEWAY.has(road.kind) && through(xs[prev], zs[prev], xs[here], zs[here])) {
        prev = here; // (through a wall: not walked)
        continue;
      }
      if (prev !== undefined && prev !== here) {
        if (!adj[prev].includes(here)) adj[prev].push(here);
        if (!adj[here].includes(prev)) adj[here].push(prev);
        const half = road.width / 2;
        const side = CARRIAGEWAY.has(road.kind) ? half + PAVEMENT : Math.max(0, half - KERB);
        sides.set(`${Math.min(prev, here)}_${Math.max(prev, here)}`, Math.min(MAX_SIDE, side));
      }
      prev = here;
    }
  }
  return {
    count: xs.length,
    streets: [...inTown].filter((n) => adj[n].length > 0),
    find: (x, z) => ids.get(`${x},${z}`),
    neighbours: (n) => adj[n],
    x: (n) => xs[n],
    z: (n) => zs[n],
    side: (a, b) => sides.get(`${Math.min(a, b)}_${Math.max(a, b)}`) ?? 0,
  };
}

/** Someone walking from one point of the network towards a neighbouring one. */
export type Pedestrian = {
  from: number;
  to: number;
  /** How far along, 0 to 1. */
  t: number;
  /** Metres per second. */
  speed: number;
  /** Their own run of random choices. */
  seed: number;
  /** Set while they are on the ground after being hit: where they lie and for how long so far. */
  down?: { x: number; z: number; heading: number; elapsed: number; lasts?: number; rag?: Ragdoll };
  /** Set while they have left their way (running off, or coming at you): where they are. */
  free?: { x: number; z: number; heading: number };
  /** Where they are drawn: follows their place on the way without ever jumping. */
  shown?: { x: number; z: number };
  /** Drawn this many times ordinary size (Dewi is 2). */
  scale?: number;
  /** Where they keep to: out past `r` metres of it, they mostly take the way back at each junction. */
  home?: { x: number; z: number; r: number };
};

/** At a junction, how often someone out past their home's edge takes the way back (else any way). */
const HOMING = 0.8;

/** A repeatable random number in [0, 1) and the seed for the next one. */
export function draw(seed: number): [number, number] {
  const s = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, s];
}

/** Scatter `count` pedestrians over the network; the same seed gives the same crowd. */
/** The point of the network nearest (x, z). */
export function nearestNode(graph: WalkGraph, x: number, z: number): number | undefined {
  let best: number | undefined;
  let bestD = Infinity;
  for (let n = 0; n < graph.count; n++) {
    if (graph.neighbours(n).length === 0) continue;
    const d = (graph.x(n) - x) ** 2 + (graph.z(n) - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

/**
 * The nearest node finder for a graph: its nodes (those with a way on) in a grid, looked through ring by ring out
 * from the point, so finding one is quick however big the graph (nearestNode looks at every node: fine once, too
 * slow for everyone on a county's network at once). The same answer as nearestNode.
 */
export function nearestNodeFinder(graph: { count: number; x(n: number): number; z(n: number): number; neighbours(n: number): number[] }, cell = 64): (x: number, z: number) => number | undefined {
  const cells = new Map<string, number[]>();
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let n = 0; n < graph.count; n++) {
    if (graph.neighbours(n).length === 0) continue;
    const cx = Math.floor(graph.x(n) / cell), cz = Math.floor(graph.z(n) / cell);
    const k = `${cx},${cz}`;
    const list = cells.get(k);
    if (list) list.push(n);
    else cells.set(k, [n]);
    x0 = Math.min(x0, cx), x1 = Math.max(x1, cx), z0 = Math.min(z0, cz), z1 = Math.max(z1, cz);
  }
  return (x, z) => {
    if (!cells.size) return undefined;
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    // (no further than the ring that takes in every cell)
    const most = Math.max(Math.abs(cx - x0), Math.abs(cx - x1), Math.abs(cz - z0), Math.abs(cz - z1));
    let best: number | undefined, bestD = Infinity;
    for (let ring = 0; ring <= most; ring++) {
      // a node in a ring further out is at least (ring - 1) cells away: done once the best is nearer than that
      if (best !== undefined && Math.sqrt(bestD) < (ring - 1) * cell) break;
      const look = (i: number, j: number) => {
        for (const n of cells.get(`${i},${j}`) ?? []) {
          const d = (graph.x(n) - x) ** 2 + (graph.z(n) - z) ** 2;
          if (d < bestD || (d === bestD && n < best!)) {
            bestD = d;
            best = n;
          }
        }
      };
      // (the ring's own cells only: its top and bottom rows, then its sides between)
      if (ring === 0) look(cx, cz);
      else {
        for (let i = cx - ring; i <= cx + ring; i++) look(i, cz - ring), look(i, cz + ring);
        for (let j = cz - ring + 1; j <= cz + ring - 1; j++) look(cx - ring, j), look(cx + ring, j);
      }
    }
    return best;
  };
}

export function spawnPedestrians(graph: WalkGraph, count: number, seed: number): Pedestrian[] {
  const out: Pedestrian[] = [];
  const anywhere = Array.from({ length: graph.count }, (_, n) => n).filter((n) => graph.neighbours(n).length > 0);
  const starts = graph.streets.length > 0 ? graph.streets : anywhere;
  if (starts.length === 0) return out;
  let s = seed | 0;
  let r: number;
  for (let k = 0; k < count; k++) {
    [r, s] = draw(s);
    const from = starts[Math.floor(r * starts.length)];
    const options = graph.neighbours(from);
    [r, s] = draw(s);
    const to = options[Math.floor(r * options.length)];
    [r, s] = draw(s);
    const t = r;
    [r, s] = draw(s);
    out.push({ from, to, t, speed: 0.9 + r * 0.9, seed: (s ^ Math.imul(k + 1, 0x9e3779b1)) | 0 });
  }
  return out;
}

const length = (g: WalkGraph, a: number, b: number) => Math.hypot(g.x(b) - g.x(a), g.z(b) - g.z(a));

/** Walk everyone on for `dt` seconds; at a junction each picks a way on, turning back only at a dead end. */
export function stepPedestrians(
  peds: Pedestrian[],
  graph: WalkGraph,
  dt: number,
  ground: (x: number, z: number) => number = () => 0,
  clear: (x: number, z: number) => { x: number; z: number } = (x, z) => ({ x, z }),
): void {
  for (const p of peds) {
    if (!p.down && !p.free && p.from >= graph.count) continue; // (no way yet: stranded till the paths come, rehomeStranded)
    if (p.down) {
      const rag = p.down.rag;
      if (rag && !rag.settled) {
        // thrown: flying, tumbling and sliding, stopped by walls. A body's made at height 0 (above the
        // ground where it was hit, here): off the ground at Harlech's height, not under it and sliding at once
        if (!rag.lifted) {
          rag.y += ground(rag.x, rag.z);
          rag.lifted = true; // (by a flag: paused, elapsed stays 0 and it climbed every frame)
        }
        stepRagdoll(rag, dt, ground);
        const free = clear(rag.x, rag.z);
        if (free.x !== rag.x || free.z !== rag.z) {
          rag.x = free.x;
          rag.z = free.z;
          rag.vx *= -0.2;
          rag.vz *= -0.2;
        }
        p.down.x = rag.x;
        p.down.z = rag.z;
      }
      p.down.elapsed += dt;
      setShown(p, p.down.x, p.down.z);
      if (p.down.elapsed >= (p.down.lasts ?? DOWN_TIME)) {
        // up again; they walk back to their way (or, off it, from where they landed: not back where they were hit)
        if (p.free) {
          p.free.x = p.down.x;
          p.free.z = p.down.z;
        }
        delete p.down;
      }
      continue;
    }
    if (p.free) {
      setShown(p, p.free.x, p.free.z); // moved by their behaviour, not along a way
      continue;
    }
    let remaining = p.speed * dt;
    for (let hop = 0; hop < 200; hop++) {
      const len = length(graph, p.from, p.to);
      const left = (1 - p.t) * len;
      if (remaining < left) {
        p.t += remaining / len;
        break;
      }
      remaining -= left;
      const came = p.from;
      p.from = p.to;
      const onward = graph.neighbours(p.from).filter((n) => n !== came);
      if (onward.length === 0) {
        p.to = came;
      } else {
        const [r, s] = draw(p.seed);
        p.seed = s;
        p.to = onward[Math.floor(r * onward.length)];
        const h = p.home;
        if (h && Math.hypot(graph.x(p.from) - h.x, graph.z(p.from) - h.z) > h.r) {
          const [r2, s2] = draw(p.seed);
          p.seed = s2;
          if (r2 < HOMING) {
            // out past home: the way that leads nearest it
            const towards = (n: number) => Math.hypot(graph.x(n) - h.x, graph.z(n) - h.z);
            p.to = onward.reduce((a, b) => (towards(b) < towards(a) ? b : a));
          }
        }
      }
      p.t = 0;
    }
    const target = placeOnWay(p, graph, SCRATCH);
    if (!p.shown) {
      p.shown = { x: target.x, z: target.z };
    } else {
      const dx = target.x - p.shown.x;
      const dz = target.z - p.shown.z;
      const d = Math.hypot(dx, dz);
      const most = (p.speed + CATCH_UP) * dt;
      if (d <= most) setShown(p, target.x, target.z);
      else setShown(p, p.shown.x + (dx / d) * most, p.shown.z + (dz / d) * most);
    }
  }
}

// where they're drawn, moved in place (not a new object every frame for every walker)
const setShown = (p: Pedestrian, x: number, z: number) => {
  if (p.shown) {
    p.shown.x = x;
    p.shown.z = z;
  } else p.shown = { x, z };
};

export type PedestrianPose = { x: number; z: number; heading: number; fallen: number; rag?: Ragdoll };
const SCRATCH = { x: 0, z: 0, heading: 0 };

/**
 * Where a pedestrian is and which way they face (0 is north, positive turns
 * left). `fallen` runs from 0, upright, to 1, flat on the ground.
 */
export function pedestrianPose(p: Pedestrian, graph: WalkGraph): PedestrianPose {
  return pedestrianPoseInto(p, graph, { x: 0, z: 0, heading: 0, fallen: 0 });
}

/** As pedestrianPose, written into `out` (for loops over everyone, every frame: no new object each time). */
export function pedestrianPoseInto(p: Pedestrian, graph: WalkGraph, out: PedestrianPose): PedestrianPose {
  out.rag = undefined;
  if (p.down) {
    if (p.down.rag) {
      out.x = p.down.rag.x;
      out.z = p.down.rag.z;
      out.heading = p.down.rag.heading;
      out.fallen = 1;
      out.rag = p.down.rag;
      return out;
    }
    out.x = p.down.x;
    out.z = p.down.z;
    out.heading = p.down.heading;
    out.fallen = Math.min(1, p.down.elapsed / FALL_TIME);
    return out;
  }
  out.fallen = 0;
  if (p.free) {
    out.x = p.free.x;
    out.z = p.free.z;
    out.heading = p.free.heading;
    return out;
  }
  const on = placeOnWay(p, graph, SCRATCH);
  out.x = p.shown ? p.shown.x : on.x;
  out.z = p.shown ? p.shown.z : on.z;
  out.heading = on.heading;
  return out;
}

/** Their exact place on the way: the line between two points, offset to its right-hand side (written into `out`). */
function placeOnWay(p: Pedestrian, graph: WalkGraph, out: { x: number; z: number; heading: number }) {
  const ax = graph.x(p.from);
  const az = graph.z(p.from);
  const dx = graph.x(p.to) - ax;
  const dz = graph.z(p.to) - az;
  const heading = Math.atan2(-dx, -dz);
  const side = graph.side(p.from, p.to);
  out.x = ax + dx * p.t + Math.cos(heading) * side;
  out.z = az + dz * p.t - Math.sin(heading) * side;
  out.heading = heading;
  return out;
}

/** Pedestrians on their feet are solid: push a body of `radius` at (x, z) out of them. */
const AVOID_POSE: PedestrianPose = { x: 0, z: 0, heading: 0, fallen: 0 };
const KNOCK_POSE: PedestrianPose = { x: 0, z: 0, heading: 0, fallen: 0 };
const GRID_POSE: PedestrianPose = { x: 0, z: 0, heading: 0, fallen: 0 };
export function avoidPedestrians(
  x: number,
  z: number,
  radius: number,
  peds: Pedestrian[],
  graph: WalkGraph,
): { x: number; z: number } {
  let px = x;
  let pz = z;
  const reach = radius + BODY;
  const at = AVOID_POSE;
  for (const p of peds) {
    if (p.down) continue;
    pedestrianPoseInto(p, graph, at);
    const dx = px - at.x;
    const dz = pz - at.z;
    const d = Math.hypot(dx, dz);
    if (d >= reach) continue;
    if (d < 1e-9) {
      px = at.x + reach;
    } else {
      px = at.x + (dx / d) * reach;
      pz = at.z + (dz / d) * reach;
    }
  }
  return { x: px, z: pz };
}

/**
 * Knock over every pedestrian a moving car is touching. They are thrown a
 * little way in the car's direction of travel, further the faster it is
 * going, and lie there until they get up. Returns how many were hit.
 */
export function knockDown(
  peds: Pedestrian[],
  graph: WalkGraph,
  car: { x: number; z: number; heading: number; speed: number },
  /** Where something asked to land at (x, z) can be, given what is solid. */
  clear: (x: number, z: number) => { x: number; z: number } = (x, z) => ({ x, z }),
  /** Told about each person knocked down, after they have been. */
  onHit: (p: Pedestrian) => void = () => {},
): number {
  if (Math.abs(car.speed) < BUMP_SPEED) return 0;
  const fx = -Math.sin(car.heading);
  const fz = -Math.cos(car.heading);
  const way = Math.sign(car.speed);
  let hit = 0;
  for (const p of peds) {
    if (p.down) continue;
    const at = pedestrianPoseInto(p, graph, KNOCK_POSE);
    const dx = at.x - car.x;
    const dz = at.z - car.z;
    if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
    const touching = [-CAR_SPAN, 0, CAR_SPAN].some(
      (o) => Math.hypot(dx - fx * o, dz - fz * o) <= CAR_REACH + BODY,
    );
    if (!touching) continue;
    const thrown = Math.min(6, 0.5 + Math.abs(car.speed) * 0.12);
    const land = clear(at.x + fx * way * thrown, at.z + fz * way * thrown);
    // thrown the way the car was going, off their feet, by how fast it was going
    const v = Math.abs(car.speed);
    p.down = {
      x: land.x,
      z: land.z,
      heading: Math.atan2(-fx * way, -fz * way),
      elapsed: 0,
      rag: newRagdoll(at.x, 0, at.z, { x: fx * way * v * 0.85, y: 1.2 + v * 0.18, z: fz * way * v * 0.85 }, hit + Math.round(at.x * 13 + at.z * 7)),
    };
    hit++;
    onHit(p);
  }
  return hit;
}

/** Where everyone standing is, worked out once a frame, in cells, so avoiding them checks only those near. */
export type PoseGrid = { xs: Float64Array; zs: Float64Array; cells: Map<number, number[]>; cell: number };
const GRID_CELL = 8;
const cellKey = (cx: number, cz: number) => (cx + 0x8000) * 0x10000 + (cz + 0x8000); // a number, not a string

/** Build the grid; pass last frame's to reuse its arrays (it's rebuilt every frame). */
export function poseGrid(peds: Pedestrian[], graph: WalkGraph, reuse?: PoseGrid): PoseGrid {
  const grid: PoseGrid =
    reuse && reuse.xs.length === peds.length ? reuse : { xs: new Float64Array(peds.length), zs: new Float64Array(peds.length), cells: new Map(), cell: GRID_CELL };
  for (const list of grid.cells.values()) list.length = 0;
  const { xs, zs, cells } = grid;
  for (let i = 0; i < peds.length; i++) {
    const p = peds[i];
    if (p.down) {
      xs[i] = NaN;
      continue;
    }
    const at = pedestrianPoseInto(p, graph, GRID_POSE);
    xs[i] = at.x;
    zs[i] = at.z;
    const key = cellKey(Math.floor(at.x / GRID_CELL), Math.floor(at.z / GRID_CELL));
    const list = cells.get(key);
    if (list) list.push(i);
    else cells.set(key, [i]);
  }
  if (cells.size > 4096) for (const [k, list] of cells) if (list.length === 0) cells.delete(k); // don't keep every cell ever visited
  return grid;
}

const NEAR: number[] = [];
const byNumber = (a: number, b: number) => a - b;
/** As avoidPedestrians, through the grid: the same people, in the same order, so the same answer. */
export function avoidInGrid(x: number, z: number, radius: number, grid: PoseGrid): { x: number; z: number } {
  const reach = radius + BODY;
  const cx = Math.floor(x / grid.cell), cz = Math.floor(z / grid.cell);
  const near = NEAR;
  near.length = 0;
  for (let i = cx - 1; i <= cx + 1; i++)
    for (let j = cz - 1; j <= cz + 1; j++) {
      const list = grid.cells.get(cellKey(i, j));
      if (list) for (const k of list) near.push(k);
    }
  if (near.length > 1) near.sort(byNumber); // in the order the full check takes them
  let px = x;
  let pz = z;
  for (const k of near) {
    const ax = grid.xs[k], az = grid.zs[k];
    const dx = px - ax;
    const dz = pz - az;
    const d = Math.hypot(dx, dz);
    if (d >= reach) continue;
    if (d < 1e-9) {
      px = ax + reach;
    } else {
      px = ax + (dx / d) * reach;
      pz = az + (dz / d) * reach;
    }
  }
  return { x: px, z: pz };
}

/**
 * The walk network made anew (a sector of the map come or gone): each person on it put at the new network's nearest
 * point to where they were, walking on along it. Anyone off the paths (stopped, fighting) keeps their own place.
 */
export function rehome(people: Pedestrian[], was: WalkGraph, now: WalkGraph): void {
  const nearest = nearestNodeFinder(now);
  for (const p of people) {
    const at = pedestrianPose(p, was);
    const n = nearest(at.x, at.z);
    if (n === undefined) continue;
    const on = now.neighbours(n);
    p.from = n;
    p.to = on.length ? on[0] : n;
    p.t = 0;
  }
}

/**
 * A walk network that grows and shrinks road by road (setRoads: those given now, by id), its points keeping their
 * numbers: the network of the sectors of the map held, changed as they come and go without everyone on it moved to
 * a new one (buildWalkGraph's network, the same for the same roads). Each segment's "through a wall?" is asked
 * once (`inside`, kept in `cache`).
 */
export function createWalkNetwork(inside?: (x: number, z: number) => boolean, cache: Map<string, boolean> = new Map()) {
  const xs: number[] = [];
  const zs: number[] = [];
  const ids = new Map<string, number>();
  const adj: number[][] = [];
  // each edge's sides, by the roads that make it (the latest held road's side), and how many roads make each point
  // a town street's
  const edgeSides = new Map<string, { road: string; side: number }[]>();
  const streetCount = new Map<number, number>();
  const held = new Map<string, { edges: [number, number, number][]; streets: number[] }>();
  let streets: number[] | undefined;
  // every point in a grid as it's made, for finding the nearest held one (nearest): never built again. Fine cells
  // for near, and coarse ones (each COARSE fine cells across) counting the points with a way on, so a search from far
  // off steps over empty land a kilometre at a time
  const CELL = 64, COARSE = 16;
  const key = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);
  const cells = new Map<number, number[]>();
  const coarse = new Map<number, number[]>();
  const live = new Map<number, number>();
  const coarseOf = (n: number) => key(Math.floor(xs[n] / (CELL * COARSE)), Math.floor(zs[n] / (CELL * COARSE)));
  const into = (m: Map<number, number[]>, k: number, n: number) => {
    const list = m.get(k);
    if (list) list.push(n);
    else m.set(k, [n]);
  };
  const node = (x: number, z: number) => {
    const k = `${x},${z}`;
    let id = ids.get(k);
    if (id === undefined) {
      id = xs.length;
      ids.set(k, id);
      xs.push(x);
      zs.push(z);
      adj.push([]);
      into(cells, key(Math.floor(x / CELL), Math.floor(z / CELL)), id);
      into(coarse, key(Math.floor(x / (CELL * COARSE)), Math.floor(z / (CELL * COARSE))), id);
    }
    return id;
  };
  /** A way on from a point gained (+1) or its last one lost (-1): its coarse cell's count of points with a way on. */
  const liven = (n: number, by: number) => {
    const k = coarseOf(n);
    const c = (live.get(k) ?? 0) + by;
    if (c > 0) live.set(k, c);
    else live.delete(k);
  };
  /** Search ring by ring out from (x, z) through a grid of cells `size` across, `ringsMost` rings at most; the best so
   * far is carried in and out (a point nearer than any in the rings not yet looked at ends it). */
  const search = (x: number, z: number, size: number, m: Map<number, number[]>, ringsMost: number, skip: (k: number) => boolean, found: { best?: number; d: number }) => {
    const cx = Math.floor(x / size), cz = Math.floor(z / size);
    for (let ring = 0; ring <= ringsMost; ring++) {
      if (found.best !== undefined && Math.sqrt(found.d) < (ring - 1) * size) return true;
      // (the ring's own cells only: its top and bottom rows, then its sides between)
      const look = (i: number, j: number) => {
        const k = key(i, j);
        if (skip(k)) return;
        for (const n of m.get(k) ?? []) {
          if (adj[n].length === 0) continue;
          const d = (xs[n] - x) ** 2 + (zs[n] - z) ** 2;
          if (d < found.d || (d === found.d && n < found.best!)) {
            found.d = d;
            found.best = n;
          }
        }
      };
      if (ring === 0) look(cx, cz);
      else {
        for (let i = cx - ring; i <= cx + ring; i++) look(i, cz - ring), look(i, cz + ring);
        for (let j = cz - ring + 1; j <= cz + ring - 1; j++) look(cx - ring, j), look(cx + ring, j);
      }
    }
    return found.best !== undefined && Math.sqrt(found.d) <= ringsMost * size;
  };
  /** The nearest point with a way on from it (as nearestNode finds it): the fine cells close by, then the coarse. */
  const nearest = (x: number, z: number): number | undefined => {
    if (!live.size) return undefined;
    const found: { best?: number; d: number } = { d: Infinity };
    if (search(x, z, CELL, cells, 8, () => false, found)) return found.best;
    // further: the coarse cells with a way on in them (a few hundred however far you are), nearest first, until the
    // next is further than the best found
    const size = CELL * COARSE;
    const near: [number, number][] = [];
    for (const k of live.keys()) {
      const i = Math.floor(k / 65536) - 32768, j = (k % 65536) - 32768;
      const dx = Math.max(i * size - x, 0, x - (i + 1) * size), dz = Math.max(j * size - z, 0, z - (j + 1) * size);
      near.push([dx * dx + dz * dz, k]);
    }
    near.sort((a, b) => a[0] - b[0]);
    for (const [d2, k] of near) {
      if (d2 > found.d) break;
      for (const n of coarse.get(k) ?? []) {
        if (adj[n].length === 0) continue;
        const d = (xs[n] - x) ** 2 + (zs[n] - z) ** 2;
        if (d < found.d || (d === found.d && n < found.best!)) {
          found.d = d;
          found.best = n;
        }
      }
    }
    return found.best;
  };
  const edgeKey = (a: number, b: number) => `${Math.min(a, b)}_${Math.max(a, b)}`;
  const through = (ax: number, az: number, bx: number, bz: number) => {
    if (!inside) return false;
    const key = `${ax},${az},${bx},${bz}`;
    const known = cache.get(key);
    if (known !== undefined) return known;
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5));
    let blocked = false;
    for (let k = 1; k < steps && !blocked; k++) if (inside(ax + ((bx - ax) * k) / steps, az + ((bz - az) * k) / steps)) blocked = true;
    cache.set(key, blocked);
    return blocked;
  };
  const add = (road: Road) => {
    const mine = { edges: [] as [number, number, number][], streets: [] as number[] };
    if (WALKABLE.has(road.kind)) {
      // (a road the bake has worked its walls out for carries them: segments by their first point's number)
      const walls = (road as Road & { walls?: number[] }).walls;
      const blocked = walls ? new Set(walls) : undefined;
      let prev: number | undefined;
      for (let i = 0; i < road.points.length; i += 2) {
        const here = node(road.points[i], road.points[i + 1]);
        if (STREET.has(road.kind)) {
          mine.streets.push(here);
          streetCount.set(here, (streetCount.get(here) ?? 0) + 1);
        }
        if (prev !== undefined && prev !== here && !CARRIAGEWAY.has(road.kind) && (blocked ? blocked.has(i / 2 - 1) : through(xs[prev], zs[prev], xs[here], zs[here]))) {
          prev = here; // (through a wall: not walked)
          continue;
        }
        if (prev !== undefined && prev !== here) {
          const half = road.width / 2;
          const side = Math.min(MAX_SIDE, CARRIAGEWAY.has(road.kind) ? half + PAVEMENT : Math.max(0, half - KERB));
          const k = edgeKey(prev, here);
          const by = edgeSides.get(k);
          if (by) by.push({ road: road.id, side });
          else {
            edgeSides.set(k, [{ road: road.id, side }]);
            if (adj[prev].length === 0) liven(prev, 1);
            if (adj[here].length === 0) liven(here, 1);
            adj[prev].push(here);
            adj[here].push(prev);
          }
          mine.edges.push([prev, here, side]);
        }
        prev = here;
      }
    }
    held.set(road.id, mine);
  };
  const remove = (id: string) => {
    const mine = held.get(id);
    if (!mine) return;
    held.delete(id);
    for (const [a, b] of mine.edges) {
      const k = edgeKey(a, b);
      const by = edgeSides.get(k);
      if (!by) continue;
      const left = by.filter((s) => s.road !== id);
      if (left.length) edgeSides.set(k, left);
      else {
        edgeSides.delete(k);
        adj[a] = adj[a].filter((n) => n !== b);
        adj[b] = adj[b].filter((n) => n !== a);
        if (adj[a].length === 0) liven(a, -1);
        if (adj[b].length === 0) liven(b, -1);
      }
    }
    for (const n of mine.streets) {
      const c = (streetCount.get(n) ?? 1) - 1;
      if (c > 0) streetCount.set(n, c);
      else streetCount.delete(n);
    }
  };
  const graph: WalkGraph = {
    get count() {
      return xs.length;
    },
    get streets() {
      return (streets ??= [...streetCount.keys()].filter((n) => adj[n].length > 0));
    },
    find: (x, z) => ids.get(`${x},${z}`),
    neighbours: (n) => adj[n],
    x: (n) => xs[n],
    z: (n) => zs[n],
    side: (a, b) => {
      const by = edgeSides.get(edgeKey(a, b));
      return by ? by[by.length - 1].side : 0;
    },
  };
  return {
    graph,
    nearest,
    townNodes(x:number,z:number) {
      const nodes:number[]=[];
      for(let a=Math.floor((x-110)/CELL);a<=Math.floor((x+110)/CELL);a++)
        for(let b=Math.floor((z-110)/CELL);b<=Math.floor((z+110)/CELL);b++)
          for(const n of cells.get(key(a,b)) ?? [])
            if(streetCount.has(n) && adj[n].length && (xs[n]-x)**2+(zs[n]-z)**2<=110**2)nodes.push(n);
      return nodes;
    },
    /** Hold exactly these roads: those not held before added, those no longer given taken away. */
    setRoads(roads: Road[]) {
      finish(this.setRoadsJob(roads));
    },
    /** setRoads a few roads at a time (slices.ts), the network whole at each pause: those come first, then those
     * gone (whoever's on one turns back along it, till rehomeJob finds them another). */
    *setRoadsJob(roads: Road[]): Job {
      const now = new Set(roads.map((r) => r.id));
      yield* batches(roads.filter((r) => !held.has(r.id)), 3, (some) => {
        for (const r of some) if (!held.has(r.id)) add(r);
        streets = undefined;
      });
      yield* batches([...held.keys()].filter((id) => !now.has(id)), 8, (some) => {
        some.forEach(remove);
        streets = undefined;
      });
    },
  };
}

/** After the network's changed: anyone whose own stretch of path is gone put at the nearest point still held (the
 * rest left where they are). */
export const rehomeStranded = (people: Pedestrian[], graph: WalkGraph, find?: (x: number, z: number) => number | undefined): void => finish(rehomeJob(people, graph, find));
/** rehomeStranded one of them at a time (slices.ts). */
export function* rehomeJob(people: Pedestrian[], graph: WalkGraph, find?: (x: number, z: number) => number | undefined): Job {
  let nearest = find;
  for (const [k, p] of people.entries()) {
    if (k % 100 === 99) yield;
    if (p.from < graph.count && graph.neighbours(p.from).includes(p.to)) continue;
    yield;
    nearest ??= nearestNodeFinder(graph);
    const n = nearest(graph.x(Math.min(p.from, graph.count - 1)), graph.z(Math.min(p.from, graph.count - 1)));
    if (n === undefined) continue;
    const on = graph.neighbours(n);
    p.from = n;
    p.to = on.length ? on[0] : n;
    p.t = 0;
  }
}

/** Which of a road's segments (by their first point's number) run through a wall, by `inside`: only those the walk
 * network asks of (a path or a footway, not a carriageway). Worked out beforehand (the native bake), so the network
 * built as sectors come asks nothing. */
export function walkWalls(road: Road, inside: (x: number, z: number) => boolean): number[] {
  if (!WALKABLE.has(road.kind) || CARRIAGEWAY.has(road.kind)) return [];
  const out: number[] = [];
  const p = road.points;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const [ax, az, bx, bz] = [p[i], p[i + 1], p[i + 2], p[i + 3]];
    if (ax === bx && az === bz) continue;
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5));
    for (let k = 1; k < steps; k++)
      if (inside(ax + ((bx - ax) * k) / steps, az + ((bz - az) * k) / steps)) {
        out.push(i / 2);
        break;
      }
  }
  return out;
}

/** A road's segments' "through a wall?" as the walk network's cache keeps them, from its walls (walkWalls). */
export function wallKeys(road: Road, walls: number[]): [string, boolean][] {
  if (!WALKABLE.has(road.kind) || CARRIAGEWAY.has(road.kind)) return [];
  const blocked = new Set(walls);
  const p = road.points;
  const out: [string, boolean][] = [];
  for (let i = 0; i + 3 < p.length; i += 2) out.push([`${p[i]},${p[i + 1]},${p[i + 2]},${p[i + 3]}`, blocked.has(i / 2)]);
  return out;
}
