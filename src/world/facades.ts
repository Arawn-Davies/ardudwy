import * as THREE from "three";
import { type Building, gardenEntrance, isCanopy, roofOf } from "./buildings";
import { STOREY, floorLevel } from "./storeys";
import { region } from "../region/active";
import { resolvedLook } from "../region/look";

/**
 * The fronts of buildings: a front door where the building's door is, and
 * framed windows along every wall, one row per storey up to the eaves.
 */

const SILL = 0.9; // metres above the floor
const WINDOW_W = 1.0;
const WINDOW_H = 1.2;
const FRAME = 0.08; // metres of frame showing round the glass
const SPACING = 3.0; // metres between window centres, at most
const MARGIN = 0.8; // metres windows keep from a corner
const DOOR_W = 1.0;
const DOOR_H = 2.05;
const DOOR_CLEAR = 1.0; // metres either side of the door kept free of windows
const PROUD = { frame: 0.03, glass: 0.045, door: 0.05 }; // metres out from the wall

// Front doors in the region's colours.
const DOOR_COLOURS = resolvedLook(region()).doors;

type Quads = { pos: number[]; nor: number[]; col: number[]; index: number[] };
const empty = (): Quads => ({ pos: [], nor: [], col: [], index: [] });

/** An upright rectangle centred at (x, z), `w` wide along (ux, uz), from y0 to y1, facing (nx, nz). */
function upright(q: Quads, x: number, z: number, ux: number, uz: number, nx: number, nz: number, w: number, y0: number, y1: number, colour?: THREE.Color) {
  const base = q.pos.length / 3;
  const hx = (ux * w) / 2;
  const hz = (uz * w) / 2;
  const corners = [
    [x - hx, y0, z - hz],
    [x + hx, y0, z + hz],
    [x + hx, y1, z + hz],
    [x - hx, y1, z - hz],
  ];
  for (const c of corners) {
    q.pos.push(...c);
    q.nor.push(nx, 0, nz);
    if (colour) q.col.push(colour.r, colour.g, colour.b);
  }
  // wind so the front face is on the normal's side: (b - a) x (c - a) is (-2hz h, 0, 2hx h)
  const h = y1 - y0;
  const out = -2 * hz * h * nx + 2 * hx * h * nz;
  if (out >= 0) q.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  else q.index.push(base, base + 2, base + 1, base, base + 3, base + 2);
}

function geometry(q: Quads, colours: boolean): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(q.pos), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(q.nor), 3));
  if (colours) g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(q.col), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(q.index), 1));
  g.computeBoundingSphere();
  return g;
}

/** A window or door in a wall: its centre on the wall line, the wall's direction and outward normal, size and height. */
export type Opening = {
  x: number;
  z: number;
  ux: number;
  uz: number;
  nx: number;
  nz: number;
  w: number;
  y0: number;
  y1: number;
  /** Which wall (footprint edge) it is in, and how far along it its centre is. */
  wall: number;
  along: number;
};

/** Where a building's windows and front door go: shared by the outside and the rooms inside. */
/** The steps' colour: the region's. */
const STEP_COLOUR = new THREE.Color(resolvedLook(region()).step);

/** A step up to a door: its rise and its tread, metres (walker.ts takes a 0.2 m rise as a stair, not a wall). */
export const STEP_RISE = 0.2;
export const STEP_TREAD = 0.28;
/** The most steps a flight has, reaching down a street that falls away from the door. */
export const MAX_STEPS = 20;
/** One step of a flight: its footprint (four corners), its top, and the ground it stands on. */
export type Step = { points: number[]; top: number; bottom: number };

/**
 * The flight of steps up to `b`'s door, where its floor stands above the street outside it: treads out from the
 * door, the first level with its sill, each a riser lower (no more than STEP_RISE), down to the street. None
 * where the door's at the street's own level. Drawn (as closed blocks) and solid, the same in both games.
 */
export function doorSteps(b: Building, groundHeight: (x: number, z: number) => number, onRoad?: (x: number, z: number) => boolean): Step[] {
  const { door, rear } = facadeLayout(b, groundHeight);
  if (!door) return [];
  const front = flight(b,door,groundHeight,onRoad);
  return rear ? front.concat(flight(b,rear,groundHeight,onRoad)) : front;
}

function flight(b: Building, door: Opening, groundHeight: (x:number,z:number)=>number, onRoad?: (x:number,z:number)=>boolean): Step[] {
  const { x, z, ux, uz, nx, nz, w, y0 } = door;
  // the ground outside the door: no lower than its base (a dip at the doorway), unless its floor's set below its
  // base (the way in front set it there: storeys.ts buildingOnFloor), when it's the ground itself
  const outside = groundHeight(x + nx * 0.5, z + nz * 0.5);
  const below = b.floor !== undefined && b.floor < b.base ? outside : Math.max(b.base, outside);
  const h = y0 - below;
  if (h <= 0.08) return [];
  const n = Math.max(1, Math.ceil(h / STEP_RISE - 1e-6));
  const rise = h / n;
  const half = (w + 0.4) / 2;
  const steps: Step[] = [];
  // (as many as it takes to reach the ground: more where the street falls away from the door, to 20 at most)
  for (let k = 0; k < MAX_STEPS; k++) {
    const o0 = k * STEP_TREAD, o1 = (k + 1) * STEP_TREAD;
    const c = (a: number, o: number) => [x + ux * a + nx * o, z + uz * a + nz * o];
    const top = y0 - k * rise;
    // each on the ground under it (its lowest point: none floating down a falling street); the flight ends
    // where it meets the ground (up a rising one)
    let ground = Infinity, highest = -Infinity;
    for (const [a, o] of [[-half, o0], [half, o0], [half, o1], [-half, o1], [0, (o0 + o1) / 2]]) {
      const [px, pz] = c(a, o);
      const g = groundHeight(px, pz);
      ground = Math.min(ground, g);
      highest = Math.max(highest, g);
    }
    if (k > 0 && top - highest < rise * 0.5) break;
    // and it stops at the kerb: never a step on a road (a street falling as steeply as the flight ran it out across)
    if (onRoad && [[-half, o1], [half, o1], [0, o1], [-half, o0], [half, o0]].some(([a, o]) => onRoad(...(c(a, o) as [number, number])))) break;
    steps.push({ points: [...c(-half, o0), ...c(half, o0), ...c(half, o1), ...c(-half, o1)], top, bottom: Math.min(below, ground) - 0.1 });
    if (k >= n - 1 && top - ground <= rise * 1.05) break; // (the foot: one riser off the ground)
  }
  return steps;
}

/**
 * The path up to each door with a flight of steps (doorSteps), as a footway from the foot of its flight to the
 * door, as wide as the flight: what a front garden's wall opens for (barriers.ts openAtRoads), the way a real
 * one has its gate. (A door at the street's level has its way already.)
 */
export function doorWays(buildings: Building[], groundHeight: (x: number, z: number) => number, onRoad?: (x: number, z: number) => boolean): { kind: string; width: number; points: number[] }[] {
  const ways: { kind: string; width: number; points: number[] }[] = [];
  for (const b of buildings) {
    const layout = facadeLayout(b, groundHeight);
    for (const door of [layout.door,layout.rear]) {
      if (!door) continue;
      const steps = flight(b,door,groundHeight,onRoad);
      if (!steps.length) continue;
      const out = steps.length * STEP_TREAD + 0.8;
      ways.push({ kind: "footway", width: door.w + 0.6, points: [door.x, door.z, door.x + door.nx * out, door.z + door.nz * out] });
    }
  }
  return ways;
}

export function facadeLayout(
  b: Building,
  groundHeight: (x: number, z: number) => number,
): { windows: Opening[]; door?: Opening; rear?: Opening } {
  if (isCanopy(b)) return { windows: [] }; // (a roof on posts: no walls to put them in)
  const n = b.points.length / 2;
  const px = (i: number) => b.points[(i % n) * 2];
  const pz = (i: number) => b.points[(i % n) * 2 + 1];
  let area = 0;
  for (let i = 0; i < n; i++) area += px(i) * pz(i + 1) - px(i + 1) * pz(i);
  const sign = area >= 0 ? 1 : -1;
  const { eaves } = roofOf(b);
  const floor0 = floorLevel(b, groundHeight); // one level for the whole building, the same as inside
  const windows: Opening[] = [];
  let door: Opening | undefined, rear: Opening | undefined;
  const garden = gardenEntrance(b);

  // which wall the door is in, and where along it
  let doorWall = -1;
  let doorAlong = 0;
  if (b.door) {
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      const ex = px(i + 1) - px(i);
      const ez = pz(i + 1) - pz(i);
      const len2 = ex * ex + ez * ez;
      if (len2 === 0) continue;
      const t = Math.min(1, Math.max(0, ((b.door[0] - px(i)) * ex + (b.door[1] - pz(i)) * ez) / len2));
      const d = Math.hypot(b.door[0] - px(i) - ex * t, b.door[1] - pz(i) - ez * t);
      if (d < best) {
        best = d;
        doorWall = i;
        doorAlong = t * Math.sqrt(len2);
      }
    }
  }

  for (let i = 0; i < n; i++) {
    const ex = px(i + 1) - px(i);
    const ez = pz(i + 1) - pz(i);
    const len = Math.hypot(ex, ez);
    if (len === 0) continue;
    const ux = ex / len;
    const uz = ez / len;
    const nx = (sign * ez) / len;
    const nz = (-sign * ex) / len;

    if (i === doorWall && b.door) {
      const y0 = floor0;
      door = { x: b.door[0], z: b.door[1], ux, uz, nx, nz, w: DOOR_W, y0, y1: y0 + DOOR_H, wall: i, along: doorAlong };
    }

    if (garden && i === (doorWall+2)%4)
      rear = { x: garden.door![0], z: garden.door![1], ux, uz, nx, nz, w: DOOR_W, y0: floor0, y1: floor0+DOOR_H, wall:i, along:len/2 };

    const usable = len - 2 * MARGIN;
    if (usable < WINDOW_W) continue;
    const count = Math.floor((usable - WINDOW_W) / SPACING) + 1;
    for (let k = 0; k < count; k++) {
      const along = count === 1 ? len / 2 : MARGIN + WINDOW_W / 2 + ((usable - WINDOW_W) * k) / (count - 1);
      const wx = px(i) + ux * along;
      const wz = pz(i) + uz * along;
      for (let storey = 0; ; storey++) {
        const sill = floor0 + storey * STOREY + SILL;
        if (sill + WINDOW_H > eaves - 0.3) break;
        if (storey === 0 && i === doorWall && Math.abs(along - doorAlong) < DOOR_CLEAR + WINDOW_W / 2) continue;
        if (storey === 0 && rear?.wall === i && Math.abs(along-rear.along)<DOOR_CLEAR+WINDOW_W/2) continue;
        windows.push({ x: wx, z: wz, ux, uz, nx, nz, w: WINDOW_W, y0: sill, y1: sill + WINDOW_H, wall: i, along });
      }
    }
  }
  return { windows, door, rear };
}

/** Merged glass, frames and doors for `buildings`, in world coordinates. */
export function buildFacadeGeometries(
  buildings: Building[],
  groundHeight: (x: number, z: number) => number,
  onRoad?: (x: number, z: number) => boolean,
): { glass: THREE.BufferGeometry; frames: THREE.BufferGeometry; doors: THREE.BufferGeometry; steps: THREE.BufferGeometry } {
  const glass = empty();
  const frames = empty();
  const doors = empty();
  const steps = empty(); // (slate grey, by vertex: STEP_COLOUR)
  const colour = new THREE.Color();
  for (const b of buildings) {
    const { windows, door, rear } = facadeLayout(b, groundHeight);
    if (door) {
      const { x, z, ux, uz, nx, nz, w, y0, y1 } = door;
      // a flight of steps up to a door above the street: each tread a closed block (doorSteps)
      for (const st of doorSteps(b, groundHeight, onRoad)) {
        const along = (k: number) => st.points[k * 2] * ux + st.points[k * 2 + 1] * uz;
        const outOf = (k: number) => st.points[k * 2] * nx + st.points[k * 2 + 1] * nz;
        const o0 = Math.min(outOf(0), outOf(2)), o1 = Math.max(outOf(0), outOf(2));
        const a0 = Math.min(along(0), along(1)), a1 = Math.max(along(0), along(1));
        const at = (a: number, o: number) => [a * ux + o * nx, a * uz + o * nz];
        const [fx, fz] = at((a0 + a1) / 2, o1);
        upright(steps, fx, fz, ux, uz, nx, nz, a1 - a0, st.bottom, st.top, STEP_COLOUR); // its front
        const [sx0, sz0] = at(a0, (o0 + o1) / 2);
        upright(steps, sx0, sz0, nx, nz, -ux, -uz, o1 - o0, st.bottom, st.top, STEP_COLOUR); // its sides
        const [sx1, sz1] = at(a1, (o0 + o1) / 2);
        upright(steps, sx1, sz1, nx, nz, ux, uz, o1 - o0, st.bottom, st.top, STEP_COLOUR);
        // its top
        const base = steps.pos.length / 3;
        for (const [a, o] of [[a0, o0], [a1, o0], [a1, o1], [a0, o1]]) {
          const [px, pz] = at(a, o);
          steps.pos.push(px, st.top, pz);
          steps.nor.push(0, 1, 0);
          steps.col.push(STEP_COLOUR.r, STEP_COLOUR.g, STEP_COLOUR.b);
        }
        const up = (a1 - a0) * (o1 - o0) * (ux * nz - uz * nx); // y of (b - a) x (d - a)
        if (up < 0) steps.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
        else steps.index.push(base, base + 2, base + 1, base, base + 3, base + 2);
      }
      colour.setHex(DOOR_COLOURS[(b.id >>> 0) % DOOR_COLOURS.length]);
      upright(doors, x + nx * PROUD.door, z + nz * PROUD.door, ux, uz, nx, nz, w, y0, y1, colour);
    }
    if (rear) {
      const {x,z,ux,uz,nx,nz,w,y0,y1} = rear;
      upright(doors,x+nx*PROUD.door,z+nz*PROUD.door,ux,uz,nx,nz,w,y0,y1,colour);
    }
    for (const { x, z, ux, uz, nx, nz, w, y0, y1 } of windows) {
      // the frame round the glass: four bars, leaving the glass clear to see through
      const fx = x + nx * PROUD.frame;
      const fz = z + nz * PROUD.frame;
      const side = (w + FRAME) / 2;
      upright(frames, fx, fz, ux, uz, nx, nz, w + 2 * FRAME, y0 - FRAME, y0); // sill
      upright(frames, fx, fz, ux, uz, nx, nz, w + 2 * FRAME, y1, y1 + FRAME); // head
      upright(frames, fx - ux * side, fz - uz * side, ux, uz, nx, nz, FRAME, y0, y1); // jambs
      upright(frames, fx + ux * side, fz + uz * side, ux, uz, nx, nz, FRAME, y0, y1);
      // The upper fanlight and the two casements sit proud of the glazing.
      // Keep the bars in the existing near-only trim batch.
      if (b.kind === "house" || b.kind === "terrace" || b.kind === "semidetached_house") {
        const cx = x + nx * .069, cz = z + nz * .069;
        const transom = y1 - .31;
        upright(frames, cx, cz, ux, uz, nx, nz, w, transom, transom + .045);
        upright(frames, cx, cz, ux, uz, nx, nz, .05, y0, transom);
      }
      upright(glass, x + nx * PROUD.glass, z + nz * PROUD.glass, ux, uz, nx, nz, w, y0, y1);
    }
  }
  return { glass: geometry(glass, false), frames: geometry(frames, false), doors: geometry(doors, true), steps: geometry(steps, true) };
}
