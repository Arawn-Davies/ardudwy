import * as T from "three";
import { batches, type Job } from "../shared/slices";
import { onRoad, type RoadIndex } from "./roadIndex";
import type { Road } from "./roads";
import { tileKey } from "./tileGrid";

type Site = { x: number; z: number; yaw: number; kind: number };
const cell = 96;

// Walk each approach separately. Local +Z faces the approaching driver.
export function roadSites(road: Road, verges: boolean, put: (site: Site) => void) {
  if (road.bridge || !/^(primary|secondary|tertiary|trunk|unclassified|residential)$/.test(road.kind)) return;
  const p = road.points;
  for (const step of [2, -2]) {
    let spacing = 0;
    for (let i = step > 0 ? 0 : p.length - 2; i + step >= 0 && i + step < p.length; i += step) {
      const j = i + step, k = j + step;
      const dx = p[j] - p[i], dz = p[j + 1] - p[i + 1];
      const len = Math.hypot(dx, dz);
      if (len < 0.01) continue;
      const yaw = Math.atan2(-dx, -dz);
      const side = step > 0 ? 0 : 1;
      const a = road.edges?.[i + side] ?? road.width / 2;
      const b = road.edges?.[j + side] ?? road.width / 2;
      const place = (t: number, inset: number, kind: number) => {
        const offset = (a + (b - a) * t + inset) / len;
        put({ x: p[i] + dx * t + dz * offset, z: p[i + 1] + dz * t - dx * offset, yaw, kind });
      };
      if (verges && road.kind !== "residential") {
        for (let d = 3; d < len; d += 6) place(d / len, 0.55, 2);
      }
      spacing -= len;
      if (spacing > 0 || len < 14 || k < 0 || k >= p.length) continue;
      const ex = p[k] - p[j], ez = p[k + 1] - p[j + 1];
      if (Math.hypot(ex, ez) < 5) continue;
      const turn = Math.atan2(dx * ez - dz * ex, dx * ex + dz * ez);
      if (Math.abs(turn) < 0.47 || Math.abs(turn) > 1.94) continue;
      place(1 - Math.min(32, len * 0.78) / len, 1.1, turn > 0 ? 1 : 0);
      spacing = 75;
    }
  }
}

// Vertex-coloured faces avoid a font, canvas, or per-sign texture.
function geometry(kind: number) {
  const pos: number[] = [], rgb: number[] = [];
  function tri(col: number, ...v: number[]) {
    pos.push(...v);
    const c = new T.Color(col);
    for (let i = 0; i < 3; i++) rgb.push(c.r, c.g, c.b);
  }
  if (kind === 2) {
    for (let i = 0; i < 32; i++) {
      const x = Math.sin(i * 23) * 0.35, z = Math.cos(i * 7) * 1.65;
      const y = 0.18 + (i % 7) * 0.043;
      tri([0x758343, 0x566936, 0x999457][i % 3], x - 0.06,-0.09,z, x + 0.06,-0.09,z + 0.09, x + 0.11,y,z + 0.15);
      tri(0x657639, x,-0.08,z - 0.06, x,-0.08,z + 0.06, x - 0.08,y * 0.9,z);
    }
  } else {
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3, b = (i + 1) * Math.PI / 3;
      const x = 0.04 * Math.cos(a), z = 0.04 * Math.sin(a);
      const u = 0.04 * Math.cos(b), v = 0.04 * Math.sin(b);
      tri(0x8c9394, x,0,z, x,2.28,z, u,0,v);
      tri(0x8c9394, u,0,v, x,2.28,z, u,2.28,v);
    }
    tri(0x80888a, -0.52,1.86,0.045, 0,2.76,0.045, 0.52,1.86,0.045);
    tri(0xd32122, -0.52,1.86,0.055, 0.52,1.86,0.055, 0,2.76,0.055);
    tri(0xfffaf0, -0.397,1.93,0.063, 0.397,1.93,0.063, 0,2.61,0.063);
    const s = kind === 1 ? 1 : -1;
    const line = [-0.10,1.98, -0.10,2.14, 0.07,2.27, 0.07,2.39];
    for (let i = 0; i < 6; i += 2) {
      const x = line[i] * s, y = line[i + 1], u = line[i + 2] * s, v = line[i + 3];
      tri(0x141516, x-0.046,y,0.07, x+0.046,y,0.07, u-0.046,v,0.07);
      tri(0x141516, u-0.046,v,0.07, x+0.046,y,0.07, u+0.046,v,0.07);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  g.computeVertexNormals();
  return g;
}

export function roadside(add: (m: T.InstancedMesh) => void, ground: (x:number,z:number) => number,
  blocked: (x:number,z:number) => boolean, detailed: () => boolean) {
  const meshes = [72, 72, 720].map((cap, kind) => {
    const m = new T.InstancedMesh(geometry(kind), new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }), cap);
    m.name = ["Left bend", "Right bend", "Verge"][kind];
    m.frustumCulled = false;
    m.userData.still = true;
    m.userData.cullRadius = 1e9;
    m.count = 0;
    add(m);
    return m;
  });
  const pivot = new T.Object3D();
  let grid = new Map<string, Site[]>(), roads: RoadIndex | undefined;
  let cx = Infinity, cz = Infinity, scale = 1, lush = false;
  function* setRoads(list: Road[], index: RoadIndex, fixedEngine = false): Job {
    const verges = !fixedEngine || detailed();
    const next = new Map<string, Site[]>();
    yield* batches(list, 40, some => {
      for (const r of some) roadSites(r, verges, site => {
        const key = tileKey(Math.floor(site.x / cell), Math.floor(site.z / cell));
        let bucket = next.get(key);
        if (!bucket) next.set(key, bucket = []);
        bucket.push(site);
      });
    });
    grid = next;
    roads = index;
    cx = Infinity;
  }
  function update(x: number, z: number, distance = 1) {
    const detail = detailed();
    if (!roads || (scale === distance && detail === lush && (cx-x)**2 + (cz-z)**2 < 144)) return;
    cx = x; cz = z; lush = detail; scale = distance;
    const span = Math.ceil(180*scale/cell);
    for (const m of meshes) m.count = 0;
    const tx = Math.floor(x / cell), tz = Math.floor(z / cell);
    for (let i = tx-span; i <= tx+span; i++) for (let j = tz-span; j <= tz+span; j++) {
      for (const p of grid.get(tileKey(i,j)) ?? []) {
        const grass = p.kind === 2, m = meshes[p.kind];
        if ((grass && !detail) || m.count >= m.instanceMatrix.count) continue;
        const d2 = ((x-p.x)**2 + (z-p.z)**2)/(scale*scale);
        if (d2 > (grass ? 64**2 : 180**2) || onRoad(p.x,p.z,roads) || blocked(p.x,p.z)) continue;
        pivot.position.set(p.x, ground(p.x,p.z), p.z);
        pivot.rotation.y = p.yaw;
        pivot.scale.set(1, grass ? (0.95 + 0.3 * Math.sin(p.x + p.z)) * Math.min(1,(4096-d2)/1900) : 1, 1);
        pivot.updateMatrix();
        m.setMatrixAt(m.count++,pivot.matrix);
      }
    }
    for (const m of meshes) m.instanceMatrix.needsUpdate = true;
  }
  return { setRoads, update };
}
