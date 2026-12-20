import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Building } from "./buildings";

/**
 * Things left outside people's front doors: mostly what you'd expect (bins,
 * recycling, plant pots, a bike), sometimes odd (a traffic cone, a shopping
 * trolley, an armchair), and now and then bizarre (a bathtub of geraniums,
 * a red dragon, a phone box, a suit of armour).
 */

export type Tier = "normal" | "odd" | "bizarre";
export type ClutterKind = { id: string; name: string; tier: Tier };

export const CLUTTER: ClutterKind[] = [
  { id: "wheelie_bin", name: "Wheelie bin", tier: "normal" },
  { id: "recycling", name: "Recycling boxes", tier: "normal" },
  { id: "plant_pots", name: "Plant pots", tier: "normal" },
  { id: "bicycle", name: "Bicycle", tier: "normal" },
  { id: "bench", name: "Garden bench", tier: "normal" },
  { id: "wellies", name: "Wellies", tier: "normal" },
  { id: "gas_bottle", name: "Gas bottles", tier: "normal" },
  { id: "traffic_cone", name: "Traffic cone", tier: "odd" },
  { id: "trolley", name: "Shopping trolley", tier: "odd" },
  { id: "armchair", name: "Old armchair", tier: "odd" },
  { id: "kayak", name: "Kayak", tier: "odd" },
  { id: "tyres", name: "Stack of tyres", tier: "odd" },
  { id: "gnome", name: "Garden gnome", tier: "odd" },
  { id: "bathtub", name: "Bathtub of geraniums", tier: "bizarre" },
  { id: "flamingo", name: "Plastic flamingos", tier: "bizarre" },
  { id: "dragon", name: "Red dragon statue", tier: "bizarre" },
  { id: "phone_box", name: "Red phone box", tier: "bizarre" },
  { id: "armour", name: "Suit of armour", tier: "bizarre" },
  { id: "toilet", name: "Toilet planter", tier: "bizarre" },
  { id: "mannequin", name: "Mannequin in a raincoat", tier: "bizarre" },
];

const TIER_CHANCE: Record<Tier, number> = { normal: 0.72, odd: 0.21, bizarre: 0.07 };
const HOMES = new Set(["house", "detached", "semidetached_house", "terrace", "residential", "bungalow", "cottage", "farm", "yes"]);
const SHARE = 0.55; // of homes with something out front

export type Placed = { id: string; building: number; x: number; z: number; yaw: number };

/** Something outside the front door of about half the homes in `buildings`, the same every time for `seed`. */
export function placeClutter(buildings: Building[], seed: number): Placed[] {
  let s = 1;
  const rand = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const out: Placed[] = [];
  for (const b of buildings) {
    // (each house its own run of chances, from the seed and its id: the same whichever other houses are loaded)
    s = (Math.imul(seed ^ Math.imul(b.id, 2654435761), 2246822519) >>> 0) || 1;
    if (!b.door || !HOMES.has(b.kind ?? "yes")) continue;
    if (rand() >= SHARE) continue;
    const r = rand();
    const tier: Tier = r < TIER_CHANCE.normal ? "normal" : r < TIER_CHANCE.normal + TIER_CHANCE.odd ? "odd" : "bizarre";
    const kinds = CLUTTER.filter((c) => c.tier === tier);
    const kind = kinds[Math.floor(rand() * kinds.length)];
    const wall = doorWall(b);
    if (!wall) continue;
    const out1 = 0.8 + rand() * 1.4; // metres out from the wall
    const side = (rand() < 0.5 ? -1 : 1) * (1.2 + rand() * 1.2); // metres to one side of the door
    out.push({
      id: kind.id,
      building: b.id,
      x: b.door[0] + wall.nx * out1 + wall.ux * side,
      z: b.door[1] + wall.nz * out1 + wall.uz * side,
      yaw: rand() * Math.PI * 2,
    });
  }
  return out;
}

/** The wall the door is in: its direction and outward normal. */
function doorWall(b: Building) {
  const n = b.points.length / 2;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < n; i++) {
    cx += b.points[i * 2] / n;
    cz += b.points[i * 2 + 1] / n;
  }
  let best: { ux: number; uz: number; nx: number; nz: number } | undefined;
  let bestD = Infinity;
  for (let i = 0; i < n; i++) {
    const ax = b.points[i * 2], az = b.points[i * 2 + 1];
    const bx = b.points[((i + 1) % n) * 2], bz = b.points[((i + 1) % n) * 2 + 1];
    const ex = bx - ax, ez = bz - az;
    const len = Math.hypot(ex, ez);
    if (len === 0) continue;
    const t = Math.max(0, Math.min(1, ((b.door![0] - ax) * ex + (b.door![1] - az) * ez) / (len * len)));
    const d = Math.hypot(b.door![0] - ax - ex * t, b.door![1] - az - ez * t);
    if (d < bestD) {
      bestD = d;
      let nx = ez / len;
      let nz = -ex / len;
      if (nx * (b.door![0] - cx) + nz * (b.door![1] - cz) < 0) [nx, nz] = [-nx, -nz];
      best = { ux: ex / len, uz: ez / len, nx, nz };
    }
  }
  return best;
}

// --- models: a few coloured shapes each, merged, standing on y = 0 ---

type Part = THREE.BufferGeometry;
const col = (g: THREE.BufferGeometry, hex: number): Part => {
  const geo = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(hex);
  const n = geo.getAttribute("position").count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  geo.deleteAttribute("uv");
  return geo;
};
const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, ry = 0) =>
  col(new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y + h / 2, z), hex);
const cyl = (r1: number, r2: number, h: number, x: number, y: number, z: number, hex: number, seg = 10) =>
  col(new THREE.CylinderGeometry(r1, r2, h, seg).translate(x, y + h / 2, z), hex);
const ball = (r: number, x: number, y: number, z: number, hex: number) => col(new THREE.SphereGeometry(r, 10, 8).translate(x, y, z), hex);
const ring = (r: number, t: number, x: number, y: number, z: number, hex: number, ry = 0) =>
  col(new THREE.TorusGeometry(r, t, 6, 16).rotateY(ry).translate(x, y, z), hex);

function parts(id: string): Part[] {
  switch (id) {
    case "wheelie_bin":
      return [box(0.58, 0.95, 0.72, 0, 0.05, 0, 0x2f5a2f), box(0.62, 0.06, 0.78, 0, 1.0, 0, 0x264a26), cyl(0.1, 0.1, 0.05, -0.2, 0, 0.3, 0x111111), cyl(0.1, 0.1, 0.05, 0.2, 0, 0.3, 0x111111)];
    case "recycling":
      return [box(0.6, 0.35, 0.4, 0, 0, 0, 0x1f4fa0), box(0.6, 0.35, 0.4, 0, 0.35, 0.02, 0x2e7d32), box(0.4, 0.08, 0.3, 0, 0.7, 0, 0xd8d0b8)];
    case "plant_pots":
      return [cyl(0.22, 0.16, 0.35, 0, 0, 0, 0xb5562e), ball(0.25, 0, 0.5, 0, 0x3f7a35), cyl(0.15, 0.11, 0.25, 0.4, 0, 0.1, 0xb5562e), ball(0.17, 0.4, 0.35, 0.1, 0xd04a6a)];
    case "bicycle":
      // the frame runs along x, so the wheels stand in the x-y plane (a torus's own), not turned across it
      return [ring(0.33, 0.025, -0.5, 0.36, 0, 0x111111), ring(0.33, 0.025, 0.5, 0.36, 0, 0x111111), box(1.0, 0.04, 0.04, 0, 0.6, 0, 0x2a6fd0), box(0.04, 0.4, 0.04, -0.15, 0.4, 0, 0x2a6fd0), box(0.25, 0.05, 0.1, -0.15, 0.82, 0, 0x111111), box(0.05, 0.05, 0.45, 0.45, 0.95, 0, 0x888888)];
    case "bench":
      return [box(1.5, 0.06, 0.45, 0, 0.42, 0, 0x7a5432), box(1.5, 0.4, 0.05, 0, 0.5, -0.22, 0x7a5432), box(0.06, 0.42, 0.45, -0.68, 0, 0, 0x333333), box(0.06, 0.42, 0.45, 0.68, 0, 0, 0x333333)];
    case "wellies":
      return [box(0.11, 0.38, 0.14, -0.08, 0, 0, 0x2e5a2a), box(0.11, 0.08, 0.28, -0.08, 0, 0.07, 0x2e5a2a), box(0.11, 0.38, 0.14, 0.08, 0, 0, 0x2e5a2a), box(0.11, 0.08, 0.28, 0.08, 0, 0.07, 0x2e5a2a)];
    case "gas_bottle":
      return [cyl(0.16, 0.16, 0.75, 0, 0, 0, 0xc0392b), ball(0.16, 0, 0.75, 0, 0xc0392b), cyl(0.16, 0.16, 0.75, 0.38, 0, 0, 0x2a6fd0), ball(0.16, 0.38, 0.75, 0, 0x2a6fd0)];
    case "traffic_cone":
      return [box(0.4, 0.04, 0.4, 0, 0, 0, 0x222222), cyl(0.03, 0.17, 0.7, 0, 0.04, 0, 0xf05a1a, 12), cyl(0.09, 0.12, 0.12, 0, 0.3, 0, 0xf2f2f2, 12)];
    case "trolley":
      return [box(0.55, 0.45, 0.85, 0, 0.45, 0, 0x9aa0a6), box(0.5, 0.03, 0.8, 0, 0.12, 0, 0x777777), box(0.55, 0.05, 0.05, 0, 1.0, -0.45, 0xd02a2a), cyl(0.06, 0.06, 0.06, -0.22, 0, -0.35, 0x111111), cyl(0.06, 0.06, 0.06, 0.22, 0, -0.35, 0x111111), cyl(0.06, 0.06, 0.06, -0.22, 0, 0.35, 0x111111), cyl(0.06, 0.06, 0.06, 0.22, 0, 0.35, 0x111111)];
    case "armchair":
      return [box(0.85, 0.42, 0.8, 0, 0, 0, 0x7a4a6a), box(0.85, 0.6, 0.2, 0, 0.42, -0.3, 0x7a4a6a), box(0.16, 0.3, 0.8, -0.35, 0.42, 0, 0x6a3a5a), box(0.16, 0.3, 0.8, 0.35, 0.42, 0, 0x6a3a5a)];
    case "kayak":
      return [col(new THREE.SphereGeometry(0.3, 12, 8).scale(1, 0.6, 5.5).translate(0, 0.18, 0), 0xf2c21a), box(0.4, 0.05, 0.6, 0, 0.33, 0, 0x222222)];
    case "tyres":
      return [0, 1, 2, 3].map((k) => col(new THREE.TorusGeometry(0.28, 0.1, 8, 16).rotateX(Math.PI / 2).translate(0, 0.1 + k * 0.2, 0), 0x1a1a1a));
    case "gnome":
      return [cyl(0.12, 0.14, 0.22, 0, 0, 0, 0x2a5ab0), ball(0.1, 0, 0.3, 0, 0xf0c8a0), cyl(0.12, 0.09, 0.12, 0, 0.28, 0.04, 0xf2f2f2), cyl(0.0, 0.11, 0.25, 0, 0.36, 0, 0xd02a2a)];
    case "bathtub":
      return [box(1.6, 0.5, 0.75, 0, 0.12, 0, 0xf4f4f0), cyl(0.05, 0.04, 0.12, -0.7, 0, -0.3, 0xc9a53a), cyl(0.05, 0.04, 0.12, 0.7, 0, -0.3, 0xc9a53a), cyl(0.05, 0.04, 0.12, -0.7, 0, 0.3, 0xc9a53a), cyl(0.05, 0.04, 0.12, 0.7, 0, 0.3, 0xc9a53a), box(1.5, 0.08, 0.65, 0, 0.58, 0, 0x4f3a24), ball(0.2, -0.45, 0.75, 0, 0xd8283a), ball(0.22, 0, 0.75, 0.1, 0xe8505a), ball(0.2, 0.45, 0.75, -0.05, 0xd8283a)];
    case "flamingo":
      return [-0.25, 0.25].flatMap((x) => [cyl(0.01, 0.01, 0.55, x, 0, 0, 0x222222, 4), col(new THREE.SphereGeometry(0.12, 10, 8).scale(1, 0.8, 1.6).translate(x, 0.65, 0), 0xf26aa0), cyl(0.02, 0.02, 0.3, x, 0.7, -0.15, 0xf26aa0, 6), ball(0.05, x, 1.02, -0.15, 0xf26aa0)]);
    case "dragon":
      return [box(0.9, 0.12, 0.5, 0, 0, 0, 0x777777), col(new THREE.SphereGeometry(0.28, 12, 8).scale(1.6, 1, 1).translate(0, 0.55, 0), 0xc8102e), box(0.1, 0.4, 0.1, -0.25, 0.12, 0, 0xc8102e), box(0.1, 0.4, 0.1, 0.25, 0.12, 0, 0xc8102e), cyl(0.08, 0.12, 0.45, 0.45, 0.65, 0, 0xc8102e), ball(0.15, 0.5, 1.12, 0, 0xc8102e), box(0.5, 0.04, 0.6, -0.05, 0.8, -0.2, 0xa00d26, 0.4), cyl(0.02, 0.08, 0.6, -0.6, 0.4, 0, 0xc8102e)];
    case "phone_box":
      return [box(0.92, 2.4, 0.92, 0, 0, 0, 0xc8102e), box(0.94, 0.25, 0.94, 0, 2.4, 0, 0xb00e28), box(0.7, 1.4, 0.95, 0, 0.6, 0, 0xcfe2ea), box(0.6, 0.1, 0.96, 0, 2.25, 0, 0xf4f4f4)];
    case "armour":
      return [box(0.4, 0.06, 0.4, 0, 0, 0, 0x555555), box(0.12, 0.85, 0.14, -0.1, 0.06, 0, 0xb8bcc0), box(0.12, 0.85, 0.14, 0.1, 0.06, 0, 0xb8bcc0), box(0.42, 0.6, 0.26, 0, 0.9, 0, 0xc8ccd0), box(0.1, 0.55, 0.12, -0.27, 0.95, 0, 0xb8bcc0), box(0.1, 0.55, 0.12, 0.27, 0.95, 0, 0xb8bcc0), cyl(0.12, 0.13, 0.28, 0, 1.52, 0, 0xc8ccd0), cyl(0.01, 0.01, 1.9, 0.32, 0.0, 0.05, 0x5a4026, 4)];
    case "toilet":
      return [box(0.38, 0.4, 0.5, 0, 0, 0.05, 0xf4f4f0), box(0.4, 0.4, 0.18, 0, 0.4, -0.2, 0xf4f4f0), ball(0.18, 0, 0.5, 0.08, 0x3f8a35), ball(0.08, 0.1, 0.65, 0.05, 0xf2d21a)];
    case "mannequin":
      return [cyl(0.15, 0.15, 0.03, 0, 0, 0, 0x444444), cyl(0.02, 0.02, 0.6, 0, 0, 0, 0x444444, 4), cyl(0.2, 0.27, 0.95, 0, 0.55, 0, 0xd9b86a), ball(0.11, 0, 1.65, 0, 0xe8dccf), box(0.08, 0.6, 0.08, -0.26, 0.85, 0, 0xd9b86a), box(0.08, 0.6, 0.08, 0.26, 0.85, 0, 0xd9b86a)];
    default:
      return [box(0.5, 0.5, 0.5, 0, 0, 0, 0xff00ff)];
  }
}

/** A model of `id`, its base on y = 0, with vertex colours. */
export function buildClutterGeometry(id: string): THREE.BufferGeometry {
  const g = mergeGeometries(parts(id))!;
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
