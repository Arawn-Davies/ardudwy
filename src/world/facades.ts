import { type Job, finish } from "../shared/slices";
import * as THREE from "three";
import { type Building, RECESS, buildingColours, gardenEntrance, isCanopy, roofOf } from "./buildings";
import { type HouseStyle, styleOf } from "./houseStyle";
import { paneOf } from "./glass";
import { skinIndex } from "./skins";
import { STOREY, floorLevel } from "./storeys";
import { region } from "../region/active";
import { resolvedLook } from "../region/look";

/**
 * The fronts of buildings: a front door where the building's door is, and windows along every wall, one row per
 * storey up to the eaves, of the kind its style has (houseStyle.ts: sashes, casements, shop windows), set back in
 * the wall with a sill and lintel; and bays, where its street has them.
 */

const STOREY_FITS = 2.1; // metres above a storey's floor there must be wall for it to have windows (storeys.ts storeyCount)
const FRAME = 0.055; // metres of frame showing round the glass
const MARGIN = 0.7; // metres windows keep from a corner
const DOOR_W = 1.0;
const DOOR_H = 2.05;
const SHOP_HEAD = 2.3; // metres above the floor a shop's windows reach; its fascia's over them
/** A bay window: half its width at the wall and at its front, how far it stands out, its sill, and its height. */
const BAY = { half: 1.15, front: 0.72, out: 0.6, sill: 0.7, head: 2.3 };
// metres out from the wall's face (less than nothing: set back in it)
const OUT = { glass: -RECESS + 0.005, frame: -RECESS + 0.03, bar: -RECESS + 0.036, door: -RECESS + 0.01 };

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
  /** A shop's window, or one a bay stands out in front of. */
  shop?: boolean;
  bay?: boolean;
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
  const { door, rear } = doorsOf(b, groundHeight);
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
  return finish(doorWaysJob(buildings, groundHeight, onRoad));
}

/** doorWays a few buildings at a time (slices.ts). */
export function* doorWaysJob(buildings: Building[], groundHeight: (x: number, z: number) => number, onRoad?: (x: number, z: number) => boolean): Job<{ kind: string; width: number; points: number[] }[]> {
  const ways: { kind: string; width: number; points: number[] }[] = [];
  let done = 0;
  for (const b of buildings) {
    if (++done % 50 === 0) yield;
    const { door: front, rear } = doorsOf(b, groundHeight);
    for (const door of [front, rear]) {
      if (!door) continue;
      const steps = flight(b,door,groundHeight,onRoad);
      if (!steps.length) continue;
      const out = steps.length * STEP_TREAD + 0.8;
      ways.push({ kind: "footway", width: door.w + 0.6, points: [door.x, door.z, door.x + door.nx * out, door.z + door.nz * out] });
    }
  }
  return ways;
}

/** A building's doors alone, as facadeLayout has them: its windows not laid out (a town's doors are looked for three
 * times over as it's laid out, and Leicester's Haymarket has 1,500 windows). */
export function doorsOf(b: Building, groundHeight: (x: number, z: number) => number): { door?: Opening; rear?: Opening } {
  const { door, rear } = layoutOf(b, groundHeight, false);
  return { door, rear };
}

export const facadeLayout = (b: Building, groundHeight: (x: number, z: number) => number) => layoutOf(b, groundHeight, true);

function layoutOf(
  b: Building,
  groundHeight: (x: number, z: number) => number,
  withWindows: boolean,
): { windows: Opening[]; door?: Opening; rear?: Opening } {
  if (isCanopy(b)) return { windows: [] }; // (a roof on posts: no walls to put them in)
  const n = b.points.length / 2;
  const px = (i: number) => b.points[(i % n) * 2];
  const pz = (i: number) => b.points[(i % n) * 2 + 1];
  let area = 0;
  for (let i = 0; i < n; i++) area += px(i) * pz(i + 1) - px(i + 1) * pz(i);
  const sign = area >= 0 ? 1 : -1;
  const eaves = withWindows ? roofOf(b).eaves : 0;
  const floor0 = floorLevel(b, groundHeight); // one level for the whole building, the same as inside
  const windows: Opening[] = [];
  let door: Opening | undefined, rear: Opening | undefined;
  const garden = gardenEntrance(b);
  const style = styleOf(b);
  const homely = !style.flat && Math.abs(area) / 2 < 260;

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

    if (!withWindows) continue;
    const put = (along: number, w: number, y0: number, y1: number, more?: Partial<Opening>) =>
      windows.push({ x: px(i) + ux * along, z: pz(i) + uz * along, ux, uz, nx, nz, w, y0, y1, wall: i, along, ...more });
    const { h, sill, spacing } = style.window;
    // the ends of a house (neither its front nor its back) have a small window or none; its front and back have them all
    const end = homely && doorWall >= 0 && i !== doorWall && Math.abs(ux * (px(doorWall + 1) - px(doorWall)) + uz * (pz(doorWall + 1) - pz(doorWall))) < 0.5 * Math.hypot(px(doorWall + 1) - px(doorWall), pz(doorWall + 1) - pz(doorWall));
    const usable = len - 2 * MARGIN;
    const w = Math.min(end ? 0.75 : style.window.w, Math.max(0.75, usable));
    if (usable < w) continue;
    const count = end ? 1 : Math.floor((usable - w) / spacing) + 1;
    const shop = style.shop !== undefined && i === doorWall && !!door;
    for (let storey = 0; ; storey++) {
      const level = floor0 + storey * STOREY;
      if (level + STOREY_FITS > eaves - 0.3) break;
      if (shop && storey === 0 && door) {
        // a shop's front: plate glass either side of its door, wall to wall
        for (const [s0, s1] of [[0.35, doorAlong - DOOR_W / 2 - 0.2], [doorAlong + DOOR_W / 2 + 0.2, len - 0.35]]) {
          const panes = Math.ceil((s1 - s0) / 3.4 - 1e-6);
          if (s1 - s0 < 0.6) continue;
          const each = (s1 - s0 - (panes - 1) * 0.2) / panes;
          for (let k = 0; k < panes; k++) put(s0 + k * (each + 0.2) + each / 2, each, level + 0.45, level + SHOP_HEAD, { shop: true });
        }
        continue;
      }
      let nearest = Infinity, bayAt = -1;
      const row: Opening[] = [];
      for (let k = 0; k < count; k++) {
        const along = count === 1 ? len / 2 : MARGIN + w / 2 + ((usable - w) * k) / (count - 1);
        if (storey === 0 && i === doorWall && Math.abs(along - doorAlong) < (DOOR_W + w) / 2 + 0.22) continue;
        if (storey === 0 && rear?.wall === i && Math.abs(along - rear.along) < (DOOR_W + w) / 2 + 0.22) continue;
        put(along, w, level + sill, Math.min(level + sill + h, eaves - 0.12));
        row.push(windows[windows.length - 1]);
        const off = Math.abs(along - doorAlong);
        // (room for it between the door and the corner)
        if (i === doorWall && off < nearest && off > BAY.half + DOOR_W / 2 + 0.15 && Math.min(along, len - along) > BAY.half + 0.08) (nearest = off), (bayAt = row.length - 1);
      }
      if (style.bay && storey === 0 && bayAt >= 0) row[bayAt].bay = true;
    }
  }
  return { windows, door, rear };
}

/** The holes a building's windows and doors need left in its walls (buildings.ts). */
export const wallHoles = ({ windows, door, rear }: ReturnType<typeof facadeLayout>): Opening[] => [...windows, ...(door ? [door] : []), ...(rear ? [rear] : [])];

/**
 * Merged glass, frames, doors, steps and bays for `buildings`, in world coordinates. The frames are everything
 * painted (sashes, sills, lintels, shop fascias), coloured by vertex; the bays' brickwork and roofs have
 * skins, as walls do (skins.ts).
 */
export function buildFacadeGeometries(
  buildings: Building[],
  groundHeight: (x: number, z: number) => number,
  onRoad?: (x: number, z: number) => boolean,
): { glass: THREE.BufferGeometry; frames: THREE.BufferGeometry; doors: THREE.BufferGeometry; steps: THREE.BufferGeometry; bays: THREE.BufferGeometry } {
  const glass = empty();
  const frames = empty();
  const doors = empty();
  const steps = empty(); // (slate grey, by vertex: STEP_COLOUR)
  const bays = { pos: [] as number[], nor: [] as number[], col: [] as number[], skin: [] as number[] };
  const colour = new THREE.Color();
  for (const b of buildings) {
    const { windows, door, rear } = facadeLayout(b, groundHeight);
    const style = styleOf(b);
    const paint = new THREE.Color(style.frame), dressing = new THREE.Color(style.dressing);
    const floor0 = floorLevel(b, groundHeight);
    if (door) {
      const { ux, uz, nx, nz } = door;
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
        level(steps, [at(a0, o0), at(a1, o0), at(a1, o1), at(a0, o1)], st.top, 1, STEP_COLOUR); // its top
      }
      colour.setHex(DOOR_COLOURS[(b.id >>> 0) % DOOR_COLOURS.length]);
    }
    for (const d of [door, rear]) {
      if (!d) continue;
      const { x, z, ux, uz, nx, nz, w, y0, y1 } = d;
      const bar = (a: number, wide: number, lo: number, hi: number, out: number, c: THREE.Color) => upright(frames, x + ux * a + nx * out, z + uz * a + nz * out, ux, uz, nx, nz, wide, lo, hi, c);
      upright(doors, x + nx * OUT.door, z + nz * OUT.door, ux, uz, nx, nz, w, y0, y1, colour);
      // its frame, and two lights in its top half over two panels
      bar(-(w - FRAME) / 2, FRAME, y0, y1, OUT.frame, paint);
      bar((w - FRAME) / 2, FRAME, y0, y1, OUT.frame, paint);
      bar(0, w - 2 * FRAME, y1 - FRAME, y1, OUT.frame, paint);
      const panel = colour.clone().multiplyScalar(0.72), light = new THREE.Color(0x3a444c);
      for (const side of [-0.21, 0.21]) {
        bar(side, 0.27, y0 + 0.2, y0 + 0.85, OUT.door + 0.008, panel);
        bar(side, 0.27, y0 + 1.15, y0 + 1.8, OUT.door + 0.008, light);
      }
      bar(0, 0.26, y0 + 0.98, y0 + 1.04, OUT.door + 0.012, new THREE.Color(0xb59a55)); // the letterbox
      if (style.lintel === "slab" && style.shop === undefined) bar(0, w + 0.3, y1, y1 + 0.2, 0.012, dressing);
    }
    // a shop's fascia over its windows: its sign's board, and the pilasters either side
    if (door && style.shop !== undefined && windows.some((o) => o.shop)) {
      const n = b.points.length / 2, i = door.wall, j = (i + 1) % n;
      const len = Math.hypot(b.points[j * 2] - b.points[i * 2], b.points[j * 2 + 1] - b.points[i * 2 + 1]);
      const { ux, uz, nx, nz, y0 } = door;
      const cx = (b.points[i * 2] + b.points[j * 2]) / 2, cz = (b.points[i * 2 + 1] + b.points[j * 2 + 1]) / 2;
      const board = new THREE.Color(style.shop);
      const lo = y0 + SHOP_HEAD + 0.06, hi = y0 + STOREY + 0.12;
      block(frames, cx, cz, ux, uz, nx, nz, len - 0.1, lo, hi, 0, 0.12, board);
      block(frames, cx, cz, ux, uz, nx, nz, len, hi, hi + 0.08, 0, 0.24, paint);
      for (const a of [-(len / 2 - 0.16), len / 2 - 0.16]) block(frames, cx + ux * a, cz + uz * a, ux, uz, nx, nz, 0.24, y0 - 0.4, lo, 0, 0.07, board);
    }
    windows.forEach((o) => {
      if (o.bay && !blocked(o, onRoad)) {
        bayWindow(b, style, o, paint, bays, frames, glass);
        return;
      }
      windowIn(o, o.shop ? "picture" : style.window.kind, paint, floor0 + Math.max(0, Math.round((o.y0 - floor0 - 0.7) / STOREY)) * STOREY, b.id, frames, glass);
      const { x, z, ux, uz, nx, nz, w, y0, y1 } = o;
      if (o.shop) return;
      block(frames, x, z, ux, uz, nx, nz, w + 0.2, y0 - 0.09, y0, -RECESS, 0.05, dressing); // its sill
      if (style.lintel === "slab") upright(frames, x + nx * 0.012, z + nz * 0.012, ux, uz, nx, nz, w + 0.3, y1, y1 + 0.2, dressing);
    });
  }
  const walls = new THREE.BufferGeometry();
  walls.setAttribute("position", new THREE.BufferAttribute(new Float32Array(bays.pos), 3));
  walls.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(bays.nor), 3));
  walls.setAttribute("color", new THREE.BufferAttribute(new Float32Array(bays.col), 3));
  walls.setAttribute("skin", new THREE.BufferAttribute(new Float32Array(bays.skin), 2));
  const { col: pane, ...panes } = glass;
  const glazing = geometry({ ...panes, col: [] }, false);
  glazing.setAttribute("pane", new THREE.BufferAttribute(new Float32Array(pane), 4));
  return { glass: glazing, frames: geometry(frames, true), doors: geometry(doors, true), steps: geometry(steps, true), bays: walls };
}

/** A level face over four corners [x, z] in turn, at `y`, facing up (1) or down (-1). */
function level(q: Quads, corners: number[][], y: number, face: 1 | -1, c: THREE.Color) {
  const base = q.pos.length / 3;
  for (const [x, z] of corners) {
    q.pos.push(x, y, z);
    q.nor.push(0, face, 0);
    q.col.push(c.r, c.g, c.b);
  }
  const [a, b, , d] = corners;
  const up = (b[1] - a[1]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[1] - a[1]); // y of (b - a) x (d - a)
  if (up * face > 0) q.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  else q.index.push(base, base + 2, base + 1, base, base + 3, base + 2);
}

/** A block on a wall, `w` wide about (x, z), from `y0` to `y1`, and from `in0` to `out` metres out of its face: its front, ends, top and underside. */
function block(q: Quads, x: number, z: number, ux: number, uz: number, nx: number, nz: number, w: number, y0: number, y1: number, in0: number, out: number, c: THREE.Color) {
  const at = (a: number, o: number) => [x + ux * a + nx * o, z + uz * a + nz * o];
  const h = w / 2, mid = (in0 + out) / 2, deep = out - in0;
  upright(q, ...(at(0, out) as [number, number]), ux, uz, nx, nz, w, y0, y1, c);
  upright(q, ...(at(-h, mid) as [number, number]), nx, nz, -ux, -uz, deep, y0, y1, c);
  upright(q, ...(at(h, mid) as [number, number]), nx, nz, ux, uz, deep, y0, y1, c);
  const under = c.clone().multiplyScalar(0.55);
  level(q, [at(-h, in0), at(h, in0), at(h, out), at(-h, out)], y1, 1, c);
  level(q, [at(-h, in0), at(h, in0), at(h, out), at(-h, out)], y0, -1, under);
}

/** The window in one opening: its frame and bars, and its glass (the room behind it is glass.ts's). */
function windowIn(o: Opening, kind: HouseStyle["window"]["kind"], paint: THREE.Color, floor: number, seed: number, frames: Quads, glass: Quads) {
  const { x, z, ux, uz, nx, nz, w, y0, y1 } = o;
  const h = y1 - y0;
  const bar = (a: number, wide: number, lo: number, hi: number, out = OUT.bar, c = paint) => upright(frames, x + ux * a + nx * out, z + uz * a + nz * out, ux, uz, nx, nz, wide, lo, hi, c);
  bar(0, w, y0, y0 + FRAME, OUT.frame);
  bar(0, w, y1 - FRAME, y1, OUT.frame);
  bar(-(w - FRAME) / 2, FRAME, y0 + FRAME, y1 - FRAME, OUT.frame);
  bar((w - FRAME) / 2, FRAME, y0 + FRAME, y1 - FRAME, OUT.frame);
  if (kind === "sash") {
    bar(0, w - 2 * FRAME, y0 + h * 0.5 - 0.025, y0 + h * 0.5 + 0.025); // the meeting rail
    bar(0, 0.025, y0 + FRAME, y1 - FRAME);
  } else if (kind === "casement") {
    const lights = Math.max(2, Math.round(w / 0.62));
    for (let k = 1; k < lights; k++) bar(-w / 2 + (w * k) / lights, 0.055, y0 + FRAME, y1 - FRAME);
    const side = seed & 1 ? 1 : -1; // one light opens at the top
    bar(side * (w / 2 - w / lights / 2), w / lights, y1 - h * 0.3, y1 - h * 0.3 + 0.05);
  } else {
    const lights = Math.max(1, Math.round(w / (kind === "strip" ? 0.75 : 1.5)));
    for (let k = 1; k < lights; k++) bar(-w / 2 + (w * k) / lights, 0.05, y0 + FRAME, y1 - FRAME);
  }
  upright(glass, x + nx * OUT.glass, z + nz * OUT.glass, ux, uz, nx, nz, w, y0, y1);
  // (along as the shader reads it: by the wall's way out, not the footprint's way round)
  const way = ux * nz - uz * nx > 0 ? 1 : -1;
  for (const [a, y] of [[-w / 2, y0], [w / 2, y0], [w / 2, y1], [-w / 2, y1]]) glass.col.push(...paneOf(a * way, y - floor, seed, w));
}

/** Whether a bay at `o` would stand on a road. */
function blocked(o: Opening, onRoad?: (x: number, z: number) => boolean): boolean {
  if (!onRoad) return false;
  const at = (a: number, d: number): [number, number] => [o.x + o.ux * a + o.nx * d, o.z + o.uz * a + o.nz * d];
  return [at(-BAY.half, 0.2), at(BAY.half, 0.2), at(-BAY.front, BAY.out + 0.25), at(BAY.front, BAY.out + 0.25)].some((q) => onRoad(...q));
}

/** A canted bay standing out from the wall round `o`: brick to its sill, glazed on its three sides, a lean-to roof. */
function bayWindow(b: Building, style: HouseStyle, o: Opening, paint: THREE.Color, walls: { pos: number[]; nor: number[]; col: number[]; skin: number[] }, frames: Quads, glass: Quads) {
  const { x, z, ux, uz, nx, nz } = o;
  const floor = o.y0 - style.window.sill;
  const at = (a: number, d: number): [number, number] => [x + ux * a + nx * d, z + uz * a + nz * d];
  const plan = [at(-BAY.half, 0), at(-BAY.front, BAY.out), at(BAY.front, BAY.out), at(BAY.half, 0)];
  const colours = buildingColours(b, style);
  const sill = floor + BAY.sill, head = floor + BAY.head;
  const face = (pts: [number, number, number][], n: [number, number, number], c: THREE.Color, skin: number) => {
    const [p, q, r] = pts;
    const cross = (q[1] - p[1]) * (r[2] - p[2]) * n[0] - (q[2] - p[2]) * (r[1] - p[1]) * n[0] + ((q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2])) * n[1] + ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) * n[2];
    const list = cross >= 0 ? pts : [...pts].reverse();
    for (let k = 1; k + 1 < list.length; k++)
      for (const v of [list[0], list[k], list[k + 1]]) {
        walls.pos.push(...v);
        walls.nor.push(...n);
        walls.col.push(c.r, c.g, c.b);
        walls.skin.push(skin, v[1] - b.base);
      }
  };
  const wall = skinIndex(style.wall), roof = skinIndex(style.roof);
  const top = head + 0.42, eave = head + 0.1;
  for (let k = 0; k < 3; k++) {
    const [p, q] = [plan[k], plan[k + 1]];
    const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz), tx = dx / len, tz = dz / len;
    let mx = tz, mz = -tx;
    if (mx * nx + mz * nz < 0) (mx = -mx), (mz = -mz);
    const cx = (p[0] + q[0]) / 2, cz = (p[1] + q[1]) / 2;
    face([[p[0], b.base - 0.6, p[1]], [q[0], b.base - 0.6, q[1]], [q[0], sill, q[1]], [p[0], sill, p[1]]], [mx, 0, mz], colours.wall, wall);
    block(frames, cx, cz, tx, tz, mx, mz, len + 0.05, sill - 0.07, sill, 0, 0.05, paint);
    block(frames, cx, cz, tx, tz, mx, mz, len + 0.08, head, eave, 0, 0.08, paint);
    windowIn({ ...o, x: cx + mx * RECESS * 0.7, z: cz + mz * RECESS * 0.7, ux: tx, uz: tz, nx: mx, nz: mz, w: len, y0: sill, y1: head }, k === 1 ? "casement" : "picture", paint, floor, b.id, frames, glass);
    // its roof, leaning back to the wall
    const f = (c: [number, number], y: number, out = 0): [number, number, number] => [c[0] + mx * out, y, c[1] + mz * out];
    const back = [at(-BAY.half * 0.8, 0), at(-BAY.front * 0.8, 0.02), at(BAY.front * 0.8, 0.02), at(BAY.half * 0.8, 0)];
    const s = 0.7, c = Math.sqrt(1 - s * s);
    face([f(p, eave, 0.1), f(q, eave, 0.1), f(back[k + 1], top), f(back[k], top)], [mx * s, c, mz * s], colours.roof, roof);
  }
}
