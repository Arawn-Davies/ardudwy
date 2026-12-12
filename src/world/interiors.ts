import * as THREE from "three";
import { type Building, rectangleOf } from "./buildings";

/**
 * Going into buildings: a room the shape of the footprint, with a floor,
 * plastered walls, a ceiling, a light and furniture to suit what the building
 * is. Generic, not anyone's real home.
 */

const DOOR_REACH = 1.5; // metres from the door you can go in or out
const CEILING = 2.8; // metres above the floor, at most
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

/** The building whose door is within reach of (x, z), if any. */
export function doorNear(x: number, z: number, buildings: Building[]): Building | undefined {
  let best: Building | undefined;
  let bestD = DOOR_REACH;
  for (const b of buildings) {
    if (!b.door) continue;
    const d = Math.hypot(b.door[0] - x, b.door[1] - z);
    if (d <= bestD) {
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

/** Where you stand on coming in: a metre inside the door. */
export function stepInside(b: Building): Pt {
  const n = doorNormal(b);
  return { x: n.dx + n.x * 1.0, z: n.dz + n.z * 1.0 };
}

/** Where you stand on going out: just outside the door. */
export function stepOutside(b: Building): Pt {
  const n = doorNormal(b);
  return { x: n.dx - n.x * 1.2, z: n.dz - n.z * 1.2 };
}

const HOMES = new Set(["house", "detached", "semidetached_house", "terrace", "residential", "apartments", "yes", "bungalow", "farm", "cottage"]);
const SHOPS = new Set(["retail", "commercial", "shop", "supermarket", "kiosk"]);
const PUBS = new Set(["pub", "hotel", "hostel"]);
const CHAPELS = new Set(["church", "chapel", "cathedral"]);

/** Floor level inside: the highest ground under the building, so no slope shows through. */
export function interiorFloor(b: Building, groundHeight: (x: number, z: number) => number): number {
  const poly = corners(b.points);
  let high = b.base;
  for (const p of poly) high = Math.max(high, groundHeight(p.x, p.z));
  const c = poly.reduce((s, p) => ({ x: s.x + p.x / poly.length, z: s.z + p.z / poly.length }), { x: 0, z: 0 });
  high = Math.max(high, groundHeight(c.x, c.z));
  return high + 0.03;
}

/** The room inside a building, in world coordinates, with its floor at `floorY`. */
export function buildInterior(b: Building, floorY = b.base + 0.02): THREE.Group {
  const room = new THREE.Group();
  room.name = `interior:${b.id}`;
  const poly = corners(b.points);
  const ceilY = Math.max(floorY + 2.3, Math.min(floorY + CEILING, b.top - 0.3));
  const contour = poly.map((p) => new THREE.Vector2(p.x, p.z));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);

  const flat = (y: number, up: boolean) => {
    const pos: number[] = [];
    for (const [i, j, k] of tris) {
      let [a, c, d] = [contour[i], contour[j], contour[k]];
      const faceUp = (c.y - a.y) * (d.x - a.x) - (c.x - a.x) * (d.y - a.y) > 0;
      if (faceUp !== up) [c, d] = [d, c];
      pos.push(a.x, y, a.y, c.x, y, c.y, d.x, y, d.y);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.computeVertexNormals();
    return g;
  };
  const floor = new THREE.Mesh(flat(floorY, true), new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.8 }));
  floor.name = "floor";
  const ceiling = new THREE.Mesh(flat(ceilY, false), new THREE.MeshStandardMaterial({ color: 0xf2eee6, roughness: 1 }));
  ceiling.name = "ceiling";

  const wallPos: number[] = [];
  const wallNor: number[] = [];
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
    const low = Math.min(b.base, floorY) - 0.1;
    const quad = [
      [ia.x, low, ia.z],
      [ic.x, low, ic.z],
      [ic.x, ceilY, ic.z],
      [ia.x, ceilY, ia.z],
    ];
    // wind each triangle to face the room
    for (const [p, q, r] of [
      [quad[0], quad[1], quad[2]],
      [quad[0], quad[2], quad[3]],
    ]) {
      const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2];
      const vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
      const facing = (uy * vz - uz * vy) * w.nx + (ux * vy - uy * vx) * w.nz;
      wallPos.push(...p, ...(facing >= 0 ? q : r), ...(facing >= 0 ? r : q));
      for (let k = 0; k < 3; k++) wallNor.push(w.nx, 0, w.nz);
    }
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(wallPos), 3));
  wg.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(wallNor), 3));
  const walls = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: 1 }));
  walls.name = "walls";
  room.add(floor, ceiling, walls);

  furnish(room, b, poly, floorY, ceilY);

  const light = new THREE.PointLight(0xffe2b8, 14, 20, 1.6);
  const centre = poly.reduce((s, p) => ({ x: s.x + p.x / poly.length, z: s.z + p.z / poly.length }), { x: 0, z: 0 });
  light.position.set(centre.x, ceilY - 0.3, centre.z);
  room.add(light);
  return room;
}

function furnish(room: THREE.Group, b: Building, poly: Pt[], floorY: number, ceilY: number): void {
  const n = poly.length;
  const px = (i: number) => poly[i % n].x;
  const pz = (i: number) => poly[i % n].z;
  let area = 0;
  for (let i = 0; i < n; i++) area += px(i) * pz(i + 1) - px(i + 1) * pz(i);
  const r = rectangleOf(px, pz, n, area / 2);
  const a0 = r.a0 + INSET, a1 = r.a1 - INSET, b0 = r.b0 + INSET, b1 = r.b1 - INSET;
  if (a1 <= a0 || b1 <= b0) return;
  const yaw = Math.atan2(-r.u[2], r.u[0]);
  const wood = new THREE.MeshStandardMaterial({ color: 0x6e4a2c, roughness: 0.7 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x55606e, roughness: 1 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.5, metalness: 0.3 });
  const door = b.door ? { x: b.door[0], z: b.door[1] } : undefined;

  /** A box `w` along the building, `d` across, `h` high, centred at local (a, b). */
  const piece = (name: string, a: number, bb: number, w: number, d: number, h: number, mat: THREE.Material) => {
    const [x, , z] = r.at(a, bb, 0);
    if (!inside(poly, x, z)) return;
    if (door && Math.hypot(x - door.x, z - door.z) < 1.6) return; // keep the doorway clear
    const half = Math.hypot(w, d) / 2;
    for (const p of poly) if (Math.hypot(p.x - x, p.z - z) < half * 0.5) return;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.name = name;
    m.position.set(x, floorY + h / 2, z);
    m.rotation.y = yaw;
    room.add(m);
  };
  const ma = (a0 + a1) / 2;
  const mb = (b0 + b1) / 2;
  const len = a1 - a0;
  const dep = b1 - b0;
  const kind = b.kind ?? "yes";

  if (SHOPS.has(kind)) {
    piece("counter", a0 + Math.min(1.5, len / 4), mb, 0.7, Math.min(2.6, dep * 0.6), 1.0, wood);
    for (let a = a0 + 2.5; a < a1 - 0.5; a += 1.6) {
      piece("shelf", a, b0 + 0.25, 1.2, 0.45, 1.8, steel);
      piece("shelf", a, b1 - 0.25, 1.2, 0.45, 1.8, steel);
    }
  } else if (PUBS.has(kind)) {
    piece("bar", ma, b0 + 0.4, Math.min(4, len * 0.6), 0.7, 1.1, wood);
    for (let a = a0 + 1; a < a1 - 0.5; a += 2.2) piece("table", a, b1 - 1, 0.8, 0.8, 0.75, wood);
  } else if (CHAPELS.has(kind)) {
    for (let a = a0 + 1.5; a < a1 - 0.5; a += 1.1) {
      piece("pew", a, b0 + dep * 0.27, 0.45, dep * 0.38, 0.9, wood);
      piece("pew", a, b1 - dep * 0.27, 0.45, dep * 0.38, 0.9, wood);
    }
    piece("altar", a0 + 0.4, mb, 0.8, 1.6, 1.0, cloth);
  } else if (HOMES.has(kind)) {
    piece("table", ma, mb, Math.min(1.6, len * 0.4), Math.min(0.9, dep * 0.4), 0.75, wood);
    piece("sofa", ma, b1 - 0.35, Math.min(2.0, len * 0.5), 0.8, 0.8, cloth);
    piece("dresser", a0 + 0.3, b0 + 0.3, 1.0, 0.45, 1.0, wood);
  } else {
    for (let a = a0 + 0.8; a < a1 - 0.5; a += 1.8) {
      for (let bb = b0 + 0.6; bb < b1 - 0.3; bb += 1.6) piece("desk", a, bb, 1.2, 0.7, 0.75, wood);
    }
  }
  void ceilY;
}
