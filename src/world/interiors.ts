import { type Wall, fitOut, holdOffWalls } from "./fitout";
import { useOf } from "./usage";
import { WALKER_RADIUS } from "../player/walker";
import { around, spatialCells } from "./spatialCells";
import * as THREE from "three";
import { type Building, gardenEntrance, rectangleOf, roofOf } from "./buildings";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RECESS } from "./buildings";
import { type Opening, facadeLayout } from "./facades";
import { STOREY, type Stairs, floorLevel, planOf } from "./storeys";

/**
 * Going into buildings: a room the shape of the footprint, with a floor,
 * plastered walls, a ceiling, a light and furniture to suit what the building
 * is. Generic, not anyone's real home.
 */

const DOOR_REACH = 1.5; // metres from the door you can go in or out
const CEILING = 2.6; // metres above the top floor, at most
const INSET = 0.9; // metres furniture keeps from the walls
const LINING = 0.15; // metres the inner walls stand in from the outer ones

type Pt = { x: number; z: number };

function corners(points: number[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < points.length; i += 2) out.push({ x: points[i], z: points[i + 1] });
  return out;
}

function inside(poly: Pt[], x: number, z: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.z > z !== b.z > z && x < a.x + ((z - a.z) * (b.x - a.x)) / (b.z - a.z)) hit = !hit;
  }
  return hit;
}

/** The wall nearest (x, z): the closest point on it and the unit normal pointing into the building. */
/** Whether (x, z) is inside the footprint and `off` metres clear of its walls (asked thousands of times a building). */
function clearInside(p: number[], x: number, z: number, off: number): boolean {
  let within = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const ax = p[j], az = p[j + 1], ex = p[i] - ax, ez = p[i + 1] - az, qx = x - ax, qz = z - az;
    if (az > z !== p[i + 1] > z && qx < (ex * qz) / ez) within = !within;
    const t = Math.max(0, Math.min(1, (qx * ex + qz * ez) / (ex * ex + ez * ez || 1)));
    const dx = qx - ex * t, dz = qz - ez * t;
    if (dx * dx + dz * dz < off * off) return false;
  }
  return within;
}

/** `keepInside`, and off the walls between the rooms (\`plan.walls\`). */
export function keepInRoom(x: number, z: number, radius: number, points: number[], walls: Wall[] | undefined): Pt {
  const held = keepInside(x, z, radius, points);
  if (!walls?.length) return held;
  const off = holdOffWalls(held.x, held.z, radius, walls);
  return off.x === held.x && off.z === held.z ? held : keepInside(off.x, off.z, radius, points);
}

function nearestWall(poly: Pt[], x: number, z: number) {
  let best = { qx: 0, qz: 0, d: Infinity, nx: 0, nz: 0 };
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len2 = ex * ex + ez * ez;
    if (len2 === 0) continue;
    const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / len2));
    const qx = a.x + ex * t;
    const qz = a.z + ez * t;
    const d = Math.hypot(x - qx, z - qz);
    if (d < best.d) {
      const len = Math.sqrt(len2);
      let nx = -ez / len;
      let nz = ex / len;
      const mx = a.x + ex / 2;
      const mz = a.z + ez / 2;
      if (!inside(poly, mx + nx * 0.05, mz + nz * 0.05)) {
        nx = -nx;
        nz = -nz;
      }
      best = { qx, qz, d, nx, nz };
    }
  }
  return best;
}

/** Keep a body of `radius` at (x, z) inside the footprint and off its walls. */
export function keepInside(x: number, z: number, radius: number, points: number[]): Pt {
  const poly = corners(points);
  let p = { x, z };
  for (let pass = 0; pass < 3; pass++) {
    const w = nearestWall(poly, p.x, p.z);
    if (inside(poly, p.x, p.z) && w.d >= radius) break;
    p = { x: w.qx + w.nx * radius, z: w.qz + w.nz * radius };
  }
  return p;
}

const nearbyDoors = spatialCells<Building>(64, (b) => {
  if (!b.door) return;
  const [x,z] = b.door;
  const other = gardenEntrance(b)?.door;
  if (!other) return around(x,z,DOOR_REACH);
  return {x0:Math.min(x,other[0])-DOOR_REACH, x1:Math.max(x,other[0])+DOOR_REACH,
    z0:Math.min(z,other[1])-DOOR_REACH, z1:Math.max(z,other[1])+DOOR_REACH};
});

function nearestEntrance(b: Building, at?: Pt) {
  if (!at) return b;
  const rear = gardenEntrance(b);
  if (!rear) return b;
  return distanceTo(at,rear)<distanceTo(at,b) ? rear : b;
}

function distanceTo(at: Pt, b: Building) {
  return Math.hypot(b.door![0]-at.x,b.door![1]-at.z);
}

export function doorDistance(b: Building, at: Pt) {
  return distanceTo(at, nearestEntrance(b,at));
}

/** The building whose door is within reach of (x, z), if any. */
export function doorNear(x: number, z: number, buildings: Building[]): Building | undefined {
  let best: Building | undefined;
  let bestD = DOOR_REACH;
  const at = {x,z};
  for (const b of nearbyDoors(buildings, x, z)) {
    if (!b.door) continue;
    const entrance = nearestEntrance(b,at);
    const d = distanceTo(at,entrance);
    if (d <= bestD && entryPoint(entrance)) {
      best = b;
      bestD = d;
    }
  }
  return best;
}

function doorNormal(b: Building): Pt & { dx: number; dz: number } {
  const [dx, dz] = b.door!;
  const w = nearestWall(corners(b.points), dx, dz);
  return { x: w.nx, z: w.nz, dx, dz };
}

// Older packs contain doors on lean-tos and narrow returns. Check the
// actual clearance only when the door first comes within reach. Sector
// eviction releases the cached point along with its building.
const entries = new WeakMap<Building, Pt | null>();

function entryPoint(b: Building): Pt | null {
  const cached = entries.get(b);
  if (cached !== undefined) return cached;
  const n = doorNormal(b);
  const poly = corners(b.points);
  let last: Pt | null = null;
  // Follow the inward normal from the threshold. Stop at the first
  // obstruction so a concave footprint cannot put us in another wing.
  for (let step = 0; step <= 7; step++) {
    const depth = (3 + step) / 10;
    const x = n.dx + n.x * depth, z = n.dz + n.z * depth;
    if (!inside(poly, x, z) || nearestWall(poly, x, z).d < WALKER_RADIUS) break;
    last = { x, z };
  }
  entries.set(b, last);
  return last;
}

/** Stand up to a metre inside a reachable doorway. */
export function stepInside(b: Building, from?: Pt): Pt {
  const at = entryPoint(nearestEntrance(b,from));
  if (!at) throw new Error("No clearance inside building " + b.id);
  return { ...at };
}

/** Where you stand on going out: just outside the door. */
export function stepOutside(b: Building, from?: Pt): Pt {
  const n = doorNormal(nearestEntrance(b,from));
  return { x: n.dx - n.x * 1.2, z: n.dz - n.z * 1.2 };
}

/** A panelled wooden door with a brass knob, drawn once (only where there's a page to draw on). */
let doorTex: THREE.Texture | undefined;
function doorTexture(): THREE.Texture | undefined {
  if (doorTex || typeof document === "undefined") return doorTex;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 256;
  const g = c.getContext("2d");
  if (!g) return undefined;
  g.fillStyle = "#7a4e2c";
  g.fillRect(0, 0, 128, 256);
  // the grain
  for (let y = 0; y < 256; y += 3) {
    g.fillStyle = `rgba(40,20,8,${0.05 + ((y * 37) % 11) / 110})`;
    g.fillRect(0, y, 128, 1);
  }
  // four sunk panels
  for (const [x, y, w, h] of [[16, 18, 40, 92], [72, 18, 40, 92], [16, 130, 40, 108], [72, 130, 40, 108]]) {
    g.fillStyle = "rgba(0,0,0,0.25)";
    g.fillRect(x, y, w, h);
    g.fillStyle = "#86593a";
    g.fillRect(x + 4, y + 4, w - 8, h - 8);
  }
  // the knob
  g.fillStyle = "#d4af37";
  g.beginPath();
  g.arc(108, 132, 6, 0, Math.PI * 2);
  g.fill();
  doorTex = new THREE.CanvasTexture(c);
  doorTex.colorSpace = THREE.SRGBColorSpace;
  return doorTex;
}
const doorMaterial = () => new THREE.MeshStandardMaterial({ color: doorTexture() ? 0xffffff : 0x7a4e2c, map: doorTexture() ?? null, roughness: 0.55 });

/** Floor level inside: the highest ground under the building, so no slope shows through. */
export const interiorFloor = floorLevel;

/** Spots in a furnished room where people go: behind the bar, at the tables. */
export type Spots = { bar?: { x: number; z: number; yaw: number }; tables: { x: number; z: number }[] };

/**
 * The rooms inside a building, in world coordinates: a floor and ceiling per
 * storey with a stairwell, the stairs, walls lined just inside the outer ones
 * with the same windows and door as the outside, furniture and lights.
 * `room.userData.plan` holds the floors and stairs, `room.userData.spots` where people go.
 */
export function buildInterior(
  b: Building,
  groundHeight: (x: number, z: number) => number = () => b.base,
  opts: { lights?: boolean } = {},
): THREE.Group {
  const room = new THREE.Group();
  room.name = `interior:${b.id}`;
  const plan = planOf(b, groundHeight);
  room.userData.plan = plan;
  const poly = corners(b.points);
  const floorY = plan.floor0;
  const top = floorY + (plan.storeys - 1) * STOREY;
  // never above the eaves, where the outside walls stop and the roof begins
  const ceilY = Math.min(top + Math.min(CEILING, Math.max(2.3, b.top - 0.3 - top)), roofOf(b).eaves - 0.02);
  const contour = poly.map((p) => new THREE.Vector2(p.x, p.z));
  const st = plan.stairs;
  // the stairwell: the stairs' footprint, a little wider, cut out of every floor above the ground
  const well = st
    ? [
        [0, -1],
        [1, -1],
        [1, 1],
        [0, 1],
      ].map(([t, w]) => new THREE.Vector2(st.x + st.ux * (t * st.run) + st.vx * w * (st.width / 2 + 0.05), st.z + st.uz * (t * st.run) + st.vz * w * (st.width / 2 + 0.05)))
    : undefined;

  const flat = (y: number, up: boolean, hole: boolean) => {
    const holes = hole && well ? [well] : [];
    const all = [...contour, ...holes.flat()];
    const tris = THREE.ShapeUtils.triangulateShape(contour, holes);
    const pos: number[] = [];
    for (const [i, j, k] of tris) {
      let [a, c, d] = [all[i], all[j], all[k]];
      const faceUp = (c.y - a.y) * (d.x - a.x) - (c.x - a.x) * (d.y - a.y) > 0;
      if (faceUp !== up) [c, d] = [d, c];
      pos.push(a.x, y, a.y, c.x, y, c.y, d.x, y, d.y);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.computeVertexNormals();
    return g;
  };
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.8 });
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0xf2eee6, roughness: 1 });
  for (let k = 0; k < plan.storeys; k++) {
    const f = new THREE.Mesh(flat(floorY + k * STOREY, true, k > 0), floorMat);
    f.name = k === 0 ? "floor" : `floor:${k}`;
    room.add(f);
    const last = k === plan.storeys - 1;
    const c = new THREE.Mesh(flat(last ? ceilY : floorY + (k + 1) * STOREY - 0.05, false, !last), ceilMat);
    c.name = last ? "ceiling" : `ceiling:${k}`;
    room.add(c);
  }
  if (st) room.add(buildStairs(st, floorY, plan.storeys));

  // the same windows and door as the outside, on every storey
  const layout = facadeLayout(b, groundHeight);
  const openings: (Opening & { door: boolean })[] = [
    ...layout.windows.filter((w) => w.y0 < ceilY).map((w) => ({ ...w, door: false })),
    ...(layout.rear ? [{ ...layout.rear, door: true }] : []),
    ...(layout.door ? [{ ...layout.door, door: true }] : []),
  ];

  const wallPos: number[] = [];
  const wallNor: number[] = [];
  const low = Math.min(b.base, floorY) - 0.1;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const c = poly[(i + 1) % poly.length];
    const w = nearestWall(poly, (a.x + c.x) / 2, (a.z + c.z) / 2);
    // line the wall a little inside, meeting its neighbours at the corners
    const prev = poly[(i - 1 + poly.length) % poly.length];
    const next = poly[(i + 2) % poly.length];
    const wp = nearestWall(poly, (prev.x + a.x) / 2, (prev.z + a.z) / 2);
    const wn = nearestWall(poly, (c.x + next.x) / 2, (c.z + next.z) / 2);
    const corner = (p: Pt, n1: { nx: number; nz: number }, n2: { nx: number; nz: number }) => {
      const sx = n1.nx + n2.nx;
      const sz = n1.nz + n2.nz;
      const dot = sx * n1.nx + sz * n1.nz || 1;
      return { x: p.x + (sx * LINING) / dot, z: p.z + (sz * LINING) / dot };
    };
    const ia = corner(a, wp, w);
    const ic = corner(c, w, wn);
    const len = Math.hypot(ic.x - ia.x, ic.z - ia.z);
    if (len === 0) continue;
    const ux = (ic.x - ia.x) / len;
    const uz = (ic.z - ia.z) / len;

    // the wall as rectangles (s0..s1 along it, y0..y1 up it), leaving holes for the openings, storey by storey
    const rects: [number, number, number, number][] = [];
    const bands: [number, number][] = [];
    for (let k = 0; k < plan.storeys; k++) {
      const y0 = k === 0 ? low : floorY + k * STOREY;
      const y1 = k === plan.storeys - 1 ? ceilY : floorY + (k + 1) * STOREY;
      bands.push([y0, y1]);
    }
    for (const [lo, hi] of bands) {
      const holes = openings
        .filter((o) => o.wall === i && o.y0 < hi && o.y1 > lo)
        .map((o) => {
          const centre = (o.x - ia.x) * ux + (o.z - ia.z) * uz; // where it falls along the lining
          return { s0: centre - o.w / 2, s1: centre + o.w / 2, y0: Math.max(o.y0, lo), y1: Math.min(o.y1, hi) };
        })
        .sort((p, q) => p.s0 - q.s0);
      let cursor = 0;
      for (const h of holes) {
        const s0 = Math.max(h.s0, cursor);
        const s1 = Math.min(h.s1, len);
        if (s1 <= s0) continue;
        if (s0 > cursor) rects.push([cursor, s0, lo, hi]);
        if (h.y0 > lo) rects.push([s0, s1, lo, h.y0]);
        if (h.y1 < hi) rects.push([s0, s1, h.y1, hi]);
        cursor = s1;
      }
      if (cursor < len) rects.push([cursor, len, lo, hi]);
    }

    for (const [s0, s1, y0, y1] of rects) {
      const p0 = [ia.x + ux * s0, y0, ia.z + uz * s0];
      const p1 = [ia.x + ux * s1, y0, ia.z + uz * s1];
      const p2 = [ia.x + ux * s1, y1, ia.z + uz * s1];
      const p3 = [ia.x + ux * s0, y1, ia.z + uz * s0];
      // wind each triangle to face the room
      for (const [p, q, r] of [
        [p0, p1, p2],
        [p0, p2, p3],
      ]) {
        const vx = q[0] - p[0], vy = q[1] - p[1], vz = q[2] - p[2];
        const wx = r[0] - p[0], wy = r[1] - p[1], wz = r[2] - p[2];
        const facing = (vy * wz - vz * wy) * w.nx + (vx * wy - vy * wx) * w.nz;
        wallPos.push(...p, ...(facing >= 0 ? q : r), ...(facing >= 0 ? r : q));
        for (let k = 0; k < 3; k++) wallNor.push(w.nx, 0, w.nz);
      }
    }
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(wallPos), 3));
  wg.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(wallNor), 3));
  const walls = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: 1 }));
  walls.name = "walls";
  room.add(walls);

  // the reveals: the room's walls stand LINING inside the outer ones, so line the depth between them round
  // each opening (its jambs, its head, and a window's sill), or you'd see through the gap to the sky and the
  // door would sit in its frame off true
  {
    const pos: number[] = [];
    for (const o of openings) {
      const y0 = Math.max(o.y0, low);
      const y1 = Math.min(o.y1, ceilY);
      if (y1 <= y0) continue;
      // (from the window, set back RECESS in the outer wall, to the room's)
      const ox = o.x - o.nx * RECESS, oz = o.z - o.nz * RECESS;
      const hx = (o.ux * o.w) / 2;
      const hz = (o.uz * o.w) / 2;
      const ix = -o.nx * (LINING - RECESS);
      const iz = -o.nz * (LINING - RECESS);
      const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      for (const side of [-1, 1]) {
        const x = ox + side * hx;
        const z = oz + side * hz;
        quad([x, y0, z], [x + ix, y0, z + iz], [x + ix, y1, z + iz], [x, y1, z]); // a jamb
      }
      const edge = (y: number) => quad([ox - hx, y, oz - hz], [ox + hx, y, oz + hz], [ox + hx + ix, y, oz + hz + iz], [ox - hx + ix, y, oz - hz + iz]);
      edge(y1); // the head
      if (!o.door) edge(y0); // a window's sill
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.computeVertexNormals();
    const reveals = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: 1, side: THREE.DoubleSide }));
    reveals.name = "reveals";
    room.add(reveals);
  }

  // see-through glass in the window openings, and a glazed front door, set back in the wall as they are outside
  const pane = (list: Opening[]) => {
    const pos: number[] = [];
    const nor: number[] = [];
    const idx: number[] = [];
    for (const o of list) {
      const base = pos.length / 3;
      const hx = (o.ux * o.w) / 2;
      const hz = (o.uz * o.w) / 2;
      const y0 = Math.max(o.y0, low);
      const y1 = Math.min(o.y1, ceilY);
      const x = o.x - o.nx * RECESS, z = o.z - o.nz * RECESS;
      pos.push(x - hx, y0, z - hz, x + hx, y0, z + hz, x + hx, y1, z + hz, x - hx, y1, z - hz);
      for (let k = 0; k < 4; k++) nor.push(-o.nx, 0, -o.nz);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nor), 3));
    g.setIndex(idx);
    return g;
  };
  const panes = new THREE.Mesh(
    pane(openings.filter((o) => !o.door)),
    new THREE.MeshStandardMaterial({ color: 0xbcd4e0, roughness: 0.05, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }),
  );
  panes.name = "panes";
  room.add(panes);
  if (layout.door) {
    const door = new THREE.Mesh(pane(layout.rear ? [layout.door,layout.rear] : [layout.door]), doorMaterial()); // a solid panelled door
    (door.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    door.name = "door";
    room.add(door);
  }

  const clear = (x: number, z: number, half: number) => {
    if (!st) return true;
    const along = (x - st.x) * st.ux + (z - st.z) * st.uz;
    const across = (x - st.x) * st.vx + (z - st.z) * st.vz;
    return !(along > -half - 1.0 && along < st.run + half + 1.0 && Math.abs(across) < st.width / 2 + half + 0.2);
  };
  const centre = poly.reduce((s, p) => ({ x: s.x + p.x / poly.length, z: s.z + p.z / poly.length }), { x: 0, z: 0 });
  // a closed door on each floor, on the longest wall away from the front door: the rest of the house
  {
    let best = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], c = poly[(i + 1) % poly.length];
      const len = Math.hypot(c.x - a.x, c.z - a.z);
      const mid = { x: (a.x + c.x) / 2, z: (a.z + c.z) / 2 };
      const fromFront = b.door ? Math.hypot(mid.x - b.door[0], mid.z - b.door[1]) : 0;
      if (len < 2 || i === layout.rear?.wall) continue;
      const score = len + fromFront * 0.5;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best >= 0) {
      const a = poly[best], c = poly[(best + 1) % poly.length];
      const len = Math.hypot(c.x - a.x, c.z - a.z);
      const ux = (c.x - a.x) / len, uz = (c.z - a.z) / len;
      const t = len * 0.3; // along the wall, off-centre
      // pointing into the room: the side of the wall that's inside the footprint (not towards its centre, which
      // on a footprint that isn't convex can lie the other way)
      let nx = -uz, nz = ux;
      if (!inside(poly, a.x + ux * t + nx * 0.3, a.z + uz * t + nz * 0.3)) {
        nx = -nx;
        nz = -nz;
      }
      const mat = doorMaterial();
      for (let k = 0; k < plan.storeys; k++) {
        const y = floorY + k * STOREY;
        const d = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2.0), mat);
        d.position.set(a.x + ux * t + nx * 0.16, y + 1.0, a.z + uz * t + nz * 0.16);
        d.rotation.y = Math.atan2(nx, nz);
        d.name = "door:inner";
        room.add(d);
      }
    }
  }
  // where people stand: near the middle of the ground floor, clear of the stairs and the walls
  {
    const spots: { x: number; z: number }[] = [];
    for (const [dx, dz] of [[0, 0], [1.2, 0.8], [-1.2, -0.8], [0.8, -1.4], [-0.8, 1.4]]) {
      const x = centre.x + dx, z = centre.z + dz;
      const held = keepInside(x, z, 0.5, b.points);
      if (held.x !== x || held.z !== z || !clear(x, z, 0.4)) continue;
      if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 1.2)) continue;
      spots.push({ x, z });
      if (spots.length >= 2) break;
    }
    room.userData.people = spots;
  }
  const use = useOf(b);
  const dwelt = use === "home" || use === "pub"; // (their own furniture; everything else is fitted out for its use)
  room.userData.spots = dwelt ? furnish(room, b, poly, floorY, use, clear) : { tables: [] };
  if (!dwelt) {
    let area = 0;
    for (let i = 0; i < poly.length; i++) area += poly[i].x * poly[(i + 1) % poly.length].z - poly[(i + 1) % poly.length].x * poly[i].z;
    const r = rectangleOf((i) => poly[i % poly.length].x, (i) => poly[i % poly.length].z, poly.length, area / 2);
    const floors = Array.from({ length: plan.storeys }, (_, k) => floorY + k * STOREY);
    const rear = gardenEntrance(b)?.door;
    const fitted = fitOut(use, {
      a0: r.a0 + LINING, a1: r.a1 - LINING, b0: r.b0 + LINING, b1: r.b1 - LINING,
      at: (a, bb) => { const [x, , z] = r.at(a, bb, 0); return { x, z }; },
      inside: (x, z, off) => clearInside(b.points, x, z, off),
      square: r.fill > 0.97,
      clear,
      doors: [b.door, rear].flatMap((d) => (d ? [{ x: d[0], z: d[1] }] : [])),
      windows: layout.windows.map((w) => ({ x: w.x, z: w.z, w: w.w })),
    }, floors, floors.map((y, k) => (k === plan.storeys - 1 ? ceilY : y + STOREY - 0.05)), b.id % 97);
    plan.walls = fitted.walls;
    if (fitted.mesh) {
      const mesh = new THREE.Mesh(fitted.mesh, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
      mesh.name = "fitout";
      room.add(mesh);
    }
    room.userData.people = fitted.people.length ? fitted.people : (room.userData.people as Pt[]).filter((p) => { const q = holdOffWalls(p.x, p.z, 0.4, plan.walls); return q.x === p.x && q.z === p.z; });
  }
  const lightSpots: THREE.Vector3[] = [];
  for (let k = 0; k < plan.storeys; k++) {
    const y = floorY + k * STOREY;
    if (k > 0 && dwelt) furnish(room, b, poly, y, "bedroom", clear);
    if (k < 3) {
      const at = new THREE.Vector3(centre.x, (k === plan.storeys - 1 ? ceilY : y + STOREY - 0.05) - 0.3, centre.z);
      lightSpots.push(at);
      if (opts.lights === true) {
        // its own light (the game instead moves a few lights it always has, so no shader is rebuilt)
        const light = new THREE.PointLight(0xffe2b8, 14, 20, 1.6);
        light.position.copy(at);
        room.add(light);
      }
    }
  }
  room.userData.lightSpots = lightSpots;
  return room;
}

const RISE = 0.18; // metres per step

/** The flights of stairs, one per storey, stacked over the same footprint. */
function buildStairs(st: Stairs, floorY: number, storeys: number): THREE.Mesh {
  const steps = Math.round(STOREY / RISE);
  const rise = STOREY / steps;
  const tread = st.run / steps;
  const parts: THREE.BufferGeometry[] = [];
  const yaw = Math.atan2(-st.uz, st.ux);
  for (let k = 0; k < storeys - 1; k++) {
    const f = floorY + k * STOREY;
    for (let i = 0; i < steps; i++) {
      const h = (i + 1) * rise;
      const g = new THREE.BoxGeometry(tread, h, st.width);
      g.rotateY(yaw);
      const along = (i + 0.5) * tread;
      g.translate(st.x + st.ux * along, f + h / 2, st.z + st.uz * along);
      parts.push(g);
    }
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ color: 0x7a5a3c, roughness: 0.8 }));
  mesh.name = "stairs";
  return mesh;
}

function furnish(
  room: THREE.Group,
  b: Building,
  poly: Pt[],
  floorY: number,
  kind: string,
  clear: (x: number, z: number, half: number) => boolean,
): Spots {
  const spots: Spots = { tables: [] };
  const n = poly.length;
  const px = (i: number) => poly[i % n].x;
  const pz = (i: number) => poly[i % n].z;
  let area = 0;
  for (let i = 0; i < n; i++) area += px(i) * pz(i + 1) - px(i + 1) * pz(i);
  const r = rectangleOf(px, pz, n, area / 2);
  const a0 = r.a0 + INSET, a1 = r.a1 - INSET, b0 = r.b0 + INSET, b1 = r.b1 - INSET;
  if (a1 <= a0 || b1 <= b0) return spots;
  const yaw = Math.atan2(-r.u[2], r.u[0]);
  const wood = new THREE.MeshStandardMaterial({ color: 0x6e4a2c, roughness: 0.7 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x55606e, roughness: 1 });
  const rear = gardenEntrance(b)?.door;
  const door = b.door ? { x: b.door[0], z: b.door[1] } : undefined;

  /** A box `w` along the building, `d` across, `h` high, centred at local (a, b). */
  const piece = (name: string, a: number, bb: number, w: number, d: number, h: number, mat: THREE.Material) => {
    const [x, , z] = r.at(a, bb, 0);
    if (!inside(poly, x, z)) return;
    // all of it in the room, not just its middle: on a footprint that isn't a rectangle a corner went through
    // the wall (a desk standing half out in the street)
    for (const [sa, sb] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const [cx, , cz] = r.at(a + (sa * w) / 2, bb + (sb * d) / 2, 0);
      if (!inside(poly, cx, cz)) return;
    }
    if (rear && Math.hypot(x-rear[0],z-rear[1]) < 1.6) return;
    if (door && Math.hypot(x - door.x, z - door.z) < 1.6) return; // keep the doorway clear
    const half = Math.hypot(w, d) / 2;
    for (const p of poly) if (Math.hypot(p.x - x, p.z - z) < half * 0.5) return;
    if (!clear(x, z, half * 0.7)) return; // and the stairs
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.name = name;
    m.position.set(x, floorY + h / 2, z);
    m.rotation.y = yaw;
    room.add(m);
    return { x, z };
  };
  const ma = (a0 + a1) / 2;
  const mb = (b0 + b1) / 2;
  const len = a1 - a0;
  const dep = b1 - b0;

  if (kind === "pub") {
    const barLen = Math.min(4, len * 0.6);
    const bar = piece("bar", ma, b0 + 0.4, barLen, 0.7, 1.1, wood);
    if (bar) {
      const [bx, , bz] = r.at(ma, b0 - 0.35, 0);
      spots.bar = { x: bx, z: bz, yaw: Math.atan2(-r.v[0], -r.v[2]) + Math.PI };
      const bottles = new THREE.MeshStandardMaterial({ color: 0x3d6a3a, roughness: 0.2, metalness: 0.2 });
      piece("backbar", ma, b0 - 0.6, barLen, 0.25, 1.9, bottles);
      for (let a = ma - barLen / 2 + 0.4; a < ma + barLen / 2; a += 0.8) piece("stool", a, b0 + 1.15, 0.35, 0.35, 0.75, wood);
    }
    for (let a = a0 + 1; a < a1 - 0.5; a += 2.2) {
      const t = piece("table", a, b1 - 1, 0.8, 0.8, 0.75, wood);
      if (t) spots.tables.push(t);
    }
  } else if (kind === "bedroom") {
    piece("bed", ma, b1 - 1.0, 2.0, 1.5, 0.55, cloth);
    piece("wardrobe", a0 + 0.3, b0 + 0.3, 1.0, 0.6, 1.9, wood);
  } else {
    piece("table", ma, mb, Math.min(1.6, len * 0.4), Math.min(0.9, dep * 0.4), 0.75, wood);
    piece("sofa", ma, b1 - 0.35, Math.min(2.0, len * 0.5), 0.8, 0.8, cloth);
    piece("dresser", a0 + 0.3, b0 + 0.3, 1.0, 0.45, 1.0, wood);
  }
  return spots;
}
