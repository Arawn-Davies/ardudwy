import * as THREE from "three";
import { type Job, batches, finish } from "../shared/slices";
import { type Road, ROAD_LIFT, surfaceOf, waySections } from "./roads";
import { skinIndex } from "./skins";
import { lot } from "./houseStyle";

/**
 * What a street has besides its carriageway: a kerb and a pavement either side where it's built up, white lines
 * down the middle of the bigger roads (and along the edges of the country ones), and double yellow lines in the
 * middle of towns. Laid on the mapped roads: a pavement is as wide as there's room for, out to a garden's wall or
 * a house's front, and stops where another road joins.
 */

export const PAVEMENT = 1.8; // metres wide, where there's room
const LEAST = 0.6; // less room than this, and there's no pavement
const KERB = 0.13; // metres of kerbstone along its edge
const UP = 0.09; // metres it stands above the road
const PAVED_BY = new Set(["residential", "tertiary", "secondary", "primary", "trunk", "unclassified", "living_street"]);
const LINED = new Set(["tertiary", "secondary", "primary", "trunk"]);
const BUILT_UP = 34; // metres from a road's middle: houses this near make it a street
const CELL = 16;

type Segment = { ax: number; az: number; bx: number; bz: number; half: number; road: number };
const cellsOf = (s: Segment, pad: number, each: (key: string) => void) => {
  for (let i = Math.floor((Math.min(s.ax, s.bx) - pad) / CELL); i <= Math.floor((Math.max(s.ax, s.bx) + pad) / CELL); i++)
    for (let j = Math.floor((Math.min(s.az, s.bz) - pad) / CELL); j <= Math.floor((Math.max(s.az, s.bz) + pad) / CELL); j++) each(`${i},${j}`);
};
const offFrom = (s: Segment, x: number, z: number) => {
  const ex = s.bx - s.ax, ez = s.bz - s.az, l2 = ex * ex + ez * ez;
  const t = l2 ? Math.min(1, Math.max(0, ((x - s.ax) * ex + (z - s.az) * ez) / l2)) : 0;
  return Math.hypot(x - s.ax - ex * t, z - s.az - ez * t);
};

export type StreetGround = {
  /** Whether a house or shop stands within BUILT_UP metres. */
  builtUp: (x: number, z: number) => boolean;
  /** Whether a pavement can't be at a point: a building, another road (than the `road`th), a wall or hedge. */
  taken: (x: number, z: number, road: number) => boolean;
  /** Whether the point's on the carriageway of a road other than the `road`th. */
  otherRoad: (x: number, z: number, road: number) => boolean;
  /** Whether the shops are here: a town's middle. */
  centre: (x: number, z: number) => boolean;
};

/** What the streets are laid round, indexed once for the whole map. */
export const streetGround = (...of: Parameters<typeof streetGroundJob>): StreetGround => finish(streetGroundJob(...of));

/** streetGround a few at a time (slices.ts). */
export function* streetGroundJob(roads: Road[], buildings: { points: number[]; kind?: string; name?: string }[], inBuilding: (x: number, z: number) => boolean, walls: { points: number[] }[]): Job<StreetGround> {
  const index = new Map<string, Segment[]>(), wallIndex = new Map<string, Segment[]>();
  const add = (to: Map<string, Segment[]>, s: Segment, pad: number) => cellsOf(s, pad, (k) => (to.get(k) ?? to.set(k, []).get(k)!).push(s));
  for (let road = 0; road < roads.length; road++) {
    const r = roads[road];
    if (road % 100 === 99) yield;
    if (surfaceOf(r.kind) === "path" || r.bridge) continue;
    for (let i = 0; i + 3 < r.points.length; i += 2) add(index, { ax: r.points[i], az: r.points[i + 1], bx: r.points[i + 2], bz: r.points[i + 3], half: r.width / 2, road }, r.width / 2);
  }
  yield* batches(walls, 100, (some) => {
    for (const w of some) for (let i = 0; i + 3 < w.points.length; i += 2) add(wallIndex, { ax: w.points[i], az: w.points[i + 1], bx: w.points[i + 2], bz: w.points[i + 3], half: 0.3, road: -1 }, 0.3);
  });
  // (houses by a coarser grid: a sixteen-metre cell with one in it, and those round it)
  const houses = new Map<string, number>(), shops = new Map<string, number>();
  let done = 0;
  for (const b of buildings) {
    if (++done % 500 === 0) yield;
    const k = `${Math.floor(b.points[0] / CELL)},${Math.floor(b.points[1] / CELL)}`;
    houses.set(k, (houses.get(k) ?? 0) + 1);
    if (/^(retail|commercial|shop|office|pub|hotel)$/.test(b.kind ?? "")) shops.set(`${Math.floor(b.points[0] / 64)},${Math.floor(b.points[1] / 64)}`, (shops.get(`${Math.floor(b.points[0] / 64)},${Math.floor(b.points[1] / 64)}`) ?? 0) + 1);
  }
  const otherRoad = (x: number, z: number, road: number) =>
    !!index.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`)?.some((s) => s.road !== road && offFrom(s, x, z) < s.half - 0.05);
  return {
    builtUp: (x, z) => {
      const r = Math.ceil(BUILT_UP / CELL), i = Math.floor(x / CELL), j = Math.floor(z / CELL);
      let n = 0;
      for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) n += houses.get(`${i + di},${j + dj}`) ?? 0;
      return n >= 4;
    },
    centre: (x, z) => {
      let n = 0;
      for (const di of [-1, 0, 1]) for (const dj of [-1, 0, 1]) n += shops.get(`${Math.floor(x / 64) + di},${Math.floor(z / 64) + dj}`) ?? 0;
      return n >= 8;
    },
    otherRoad,
    taken: (x, z, road) => otherRoad(x, z, road) || !!wallIndex.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`)?.some((s) => offFrom(s, x, z) < s.half) || inBuilding(x, z),
  };
}

const KERBSTONE = new THREE.Color(0xa3a099), WHITE = new THREE.Color(0xdedcd3), YELLOW = new THREE.Color(0xd0a93a);
const TARMAC = [0x8b8985, 0x817f7c, 0x94918b, 0x86837d].map((c) => new THREE.Color(c));

/**
 * The kerbs, pavements and painted lines of `list` (each a road and its place in the whole map's list), as one
 * geometry coloured by vertex, with skins (skins.ts). `mark`, if given, is told each metre of pavement laid.
 */
export function buildStreets(list: { road: Road; n: number }[], ground: StreetGround, height: (x: number, z: number) => number, mark?: (x: number, z: number) => void): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], skin: number[] = [];
  const asphalt = skinIndex("asphalt"), stone = skinIndex("kerb");
  type P = [number, number, number];
  const face = (a: P, b: P, c: P, d: P, toward: P, colour: THREE.Color, k: number) => {
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    const way = nx * toward[0] + ny * toward[1] + nz * toward[2] >= 0 ? 1 : -1;
    (nx *= way / l), (ny *= way / l), (nz *= way / l);
    for (const p of way > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) {
      pos.push(...p);
      nor.push(nx, ny, nz);
      col.push(colour.r, colour.g, colour.b);
      skin.push(k, 0);
    }
  };
  for (const { road, n } of list) {
    if (road.bridge || !PAVED_BY.has(road.kind)) continue;
    const line = waySections(road.points, road.edges);
    if (line.length < 2) continue;
    const half = road.width / 2;
    const town = line.map((c) => ground.builtUp(c.x, c.z));
    const tarmac = TARMAC[Math.floor(lot(n, 3, 5) * TARMAC.length)];
    const paved: { l: number[]; r: number[] } = { l: [], r: [] };
    for (const side of [1, -1]) {
      // how wide it can be at each section, then the stretches where there's one
      const at = (k: number, out: number): [number, number] => {
        const c = line[k], e = (road.edges ? (side > 0 ? c.l : c.r) : half) + out;
        return [c.x + side * c.dz * e, c.z - side * c.dx * e];
      };
      const wide = line.map((_, k) => {
        if (!town[k] || ground.otherRoad(...at(k, 0.02), n)) return 0;
        let w = 0;
        while (w < PAVEMENT - 1e-6 && !ground.taken(...at(k, w + 0.3), n)) w += 0.3;
        return w < LEAST ? 0 : w;
      });
      paved[side > 0 ? "l" : "r"] = wide;
      const point = (k: number, out: number, up: number, g = out): P => {
        const [x, z] = at(k, out), [gx, gz] = at(k, g);
        return [x, height(gx, gz) + ROAD_LIFT + up, z];
      };
      let from = 0;
      while (from < line.length - 1) {
        if (!wide[from] || !wide[from + 1]) {
          from++;
          continue;
        }
        // as far on as it runs straight and level enough to be one piece
        let to = from + 1;
        while (to + 1 < line.length && wide[to + 1] === wide[from] && wide[to] === wide[from] && to - from < 6) {
          const a = point(from, 0, 0), b = point(to + 1, 0, 0), a2 = point(from, wide[from], 0), b2 = point(to + 1, wide[from], 0);
          let straight = true;
          for (let k = from + 1; k <= to && straight; k++) {
            const t = Math.hypot(line[k].x - line[from].x, line[k].z - line[from].z) / Math.max(1e-6, Math.hypot(line[to + 1].x - line[from].x, line[to + 1].z - line[from].z));
            for (const [p, q, m] of [[a, b, point(k, 0, 0)], [a2, b2, point(k, wide[from], 0)]]) if (Math.hypot(p[0] + (q[0] - p[0]) * t - m[0], p[1] + (q[1] - p[1]) * t - m[1], p[2] + (q[2] - p[2]) * t - m[2]) > 0.03) straight = false;
          }
          if (!straight) break;
          to++;
        }
        const w0 = wide[from], w1 = wide[to];
        const [c, d] = [line[from], line[to]];
        const inward: P = [-side * c.dz, 0, side * c.dx], outward: P = [side * c.dz, 0, -side * c.dx], up: P = [0, 1, 0];
        face(point(from, 0, -0.06), point(to, 0, -0.06), point(to, 0, UP), point(from, 0, UP), inward, KERBSTONE, stone);
        face(point(from, 0, UP), point(to, 0, UP), point(to, KERB, UP, 0), point(from, KERB, UP, 0), up, KERBSTONE, stone);
        face(point(from, KERB, UP, 0), point(to, KERB, UP, 0), point(to, w1, UP), point(from, w0, UP), up, tarmac, asphalt);
        face(point(from, w0, UP), point(to, w1, UP), point(to, w1, -0.35), point(from, w0, -0.35), outward, KERBSTONE, stone);
        for (const [k, w, way] of [[from, w0, from === 0 || !wide[from - 1] ? -1 : 0], [to, w1, to === line.length - 1 || !wide[to + 1] ? 1 : 0]])
          if (way) face(point(k, 0, -0.06), point(k, w, -0.35), point(k, w, UP), point(k, 0, UP), [way * c.dx, 0, way * c.dz], KERBSTONE, stone); // its end
        if (mark) {
          const len = Math.hypot(d.x - c.x, d.z - c.z);
          for (let s = 0; s <= len; s += 0.5) for (let o = 0; o <= w0; o += 0.45) {
            const p = at(from, o), q = at(to, o), t = len ? s / len : 0;
            mark(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t);
          }
        }
        from = to;
      }
    }
    // the painted lines: strips along it, `off` metres from its middle (its left +), for the lengths `on`
    const along = [0];
    for (let k = 1; k < line.length; k++) along.push(along[k - 1] + Math.hypot(line[k].x - line[k - 1].x, line[k].z - line[k - 1].z));
    const stripe = (off: (k: number) => number, w: number, dash: number, gap: number, colour: THREE.Color, wanted: (k: number) => boolean) => {
      for (let k = 0; k + 1 < line.length; k++) {
        if (!wanted(k) || !wanted(k + 1)) continue;
        const s0 = along[k], s1 = along[k + 1], len = s1 - s0;
        if (len < 1e-3) continue;
        const put = (from: number, to: number) => {
          const p = (s: number, o: number): P => {
            const t = (s - s0) / len, a = line[k], b = line[k + 1], q = off(k) + (off(k + 1) - off(k)) * t + o;
            const x = a.x + (b.x - a.x) * t + (a.dz + (b.dz - a.dz) * t) * q, z = a.z + (b.z - a.z) * t - (a.dx + (b.dx - a.dx) * t) * q;
            return [x, onRoadway(k, t, q) + 0.012, z];
          };
          face(p(from, -w / 2), p(to, -w / 2), p(to, w / 2), p(from, w / 2), [0, 1, 0], colour, asphalt);
        };
        if (!gap) put(s0, s1);
        else
          for (let q = Math.floor(s0 / (dash + gap)); q * (dash + gap) < s1; q++) {
            const a = Math.max(s0, q * (dash + gap)), b = Math.min(s1, q * (dash + gap) + dash);
            if (b - a > 0.02) put(a, b);
          }
      }
    };
    // (the road's own surface there: flat across between its two edges)
    const edgeOf = (k: number, left: boolean) => (road.edges ? (left ? line[k].l : line[k].r) : half);
    const onRoadway = (k: number, t: number, q: number) => {
      const across = (m: number) => {
        const c = line[m], l = edgeOf(m, true), r = edgeOf(m, false);
        const hl = height(c.x + c.dz * l, c.z - c.dx * l), hr = height(c.x - c.dz * r, c.z + c.dx * r);
        return hr + (hl - hr) * ((q + r) / Math.max(0.1, l + r));
      };
      return across(k) + (across(k + 1) - across(k)) * t + ROAD_LIFT;
    };
    const clear = line.map((c) => !ground.otherRoad(c.x, c.z, n));
    const whole = (k: number) => edgeOf(k, true) + edgeOf(k, false) >= 5.2;
    if (LINED.has(road.kind)) {
      const middle = (k: number) => (edgeOf(k, true) - edgeOf(k, false)) / 2;
      stripe(middle, 0.1, 2, 4, WHITE, (k) => clear[k] && whole(k) && town[k]);
      stripe(middle, 0.1, 3, 6, WHITE, (k) => clear[k] && whole(k) && !town[k]);
      if (road.kind === "trunk" || road.kind === "primary")
        for (const s of [1, -1]) {
          const open = line.map((c, k) => !ground.otherRoad(c.x + s * c.dz * (edgeOf(k, s > 0) - 0.1), c.z - s * c.dx * (edgeOf(k, s > 0) - 0.1), n));
          stripe((k) => s * (edgeOf(k, s > 0) - 0.22), 0.12, 0, 0, WHITE, (k) => open[k] && !town[k]);
        }
    }
    const middleK = line[Math.floor(line.length / 2)];
    if (lot(n, 7, 9) < 0.8 && ground.centre(middleK.x, middleK.z))
      for (const [s, wide] of [[1, paved.l], [-1, paved.r]] as [number, number[]][])
        for (const o of [0.2, 0.36]) stripe((k) => s * (edgeOf(k, s > 0) - o), 0.07, 0, 0, YELLOW, (k) => wide[k] > 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(col), 3));
  g.setAttribute("skin", new THREE.BufferAttribute(new Float32Array(skin), 2));
  g.computeBoundingSphere();
  return g;
}
