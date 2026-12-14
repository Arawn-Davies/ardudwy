import { tileKey } from "./tileGrid";

/** Solid footprints (flattened x, z corners, not closed), found by chunk. */
export type ObstacleIndex = { size: number; chunks: Map<string, number[][]> };

export function buildObstacleIndex(footprints: number[][], size: number): ObstacleIndex {
  const chunks = new Map<string, number[][]>();
  for (const f of footprints) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < f.length; i += 2) {
      x0 = Math.min(x0, f[i]);
      x1 = Math.max(x1, f[i]);
      z0 = Math.min(z0, f[i + 1]);
      z1 = Math.max(z1, f[i + 1]);
    }
    for (let cx = Math.floor(x0 / size); cx <= Math.floor(x1 / size); cx++) {
      for (let cz = Math.floor(z0 / size); cz <= Math.floor(z1 / size); cz++) {
        const key = tileKey(cx, cz);
        const list = chunks.get(key);
        if (list) list.push(f);
        else chunks.set(key, [f]);
      }
    }
  }
  return { size, chunks };
}

/** Push (x, z) out of one footprint if a circle of `radius` there overlaps it. */
function pushOut(x: number, z: number, radius: number, f: number[]): { x: number; z: number } | undefined {
  const n = f.length / 2;
  let best = Infinity;
  let bx = 0;
  let bz = 0;
  let inside = false;
  for (let i = 0; i < n; i++) {
    const ax = f[i * 2];
    const az = f[i * 2 + 1];
    const cx = f[((i + 1) % n) * 2];
    const cz = f[((i + 1) % n) * 2 + 1];
    if (az > z !== cz > z && x < ax + ((z - az) * (cx - ax)) / (cz - az)) inside = !inside;
    const ex = cx - ax;
    const ez = cz - az;
    const len2 = ex * ex + ez * ez;
    const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / len2));
    const px = ax + ex * t;
    const pz = az + ez * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best) {
      best = d;
      bx = px;
      bz = pz;
    }
  }
  if (!inside && best >= radius) return undefined;
  let dx = x - bx;
  let dz = z - bz;
  if (best < 1e-9) {
    // exactly on the wall: step off it square to the nearest corner pair
    dx = 1;
    dz = 0;
    for (let i = 0; i < n; i++) {
      const ax = f[i * 2], az = f[i * 2 + 1];
      const cx = f[((i + 1) % n) * 2], cz = f[((i + 1) % n) * 2 + 1];
      const cross = (cx - ax) * (z - az) - (cz - az) * (x - ax);
      const within = (x - ax) * (cx - ax) + (z - az) * (cz - az);
      const len2 = (cx - ax) ** 2 + (cz - az) ** 2;
      if (Math.abs(cross) < 1e-9 && within >= 0 && within <= len2 && len2 > 0) {
        const len = Math.sqrt(len2);
        dx = (cz - az) / len;
        dz = -(cx - ax) / len;
        break;
      }
    }
    return { x: bx + dx * radius, z: bz + dz * radius };
  }
  const sign = inside ? -1 : 1; // from inside, leave through the nearest wall
  return { x: bx + (sign * dx * radius) / best, z: bz + (sign * dz * radius) / best };
}

/** Where a circle of `radius` asked to be at (x, z) ends up once buildings push back. */
/** Whether (x, z) is inside any footprint (pushed out of one, it would move). */
export function insideAny(x: number, z: number, index: ObstacleIndex): boolean {
  const p = resolve(x, z, 0.05, index);
  return Math.abs(p.x - x) + Math.abs(p.z - z) > 1e-6;
}

/** How far up you step without a jump: a top this little above your feet (or below them) you walk onto. */
export const STEP_UP = 0.5;

/**
 * Pushed clear of every footprint near (x, z), `radius` away; `below` (a footprint) says those you're above
 * (stood on a wall's top, its footprint is under your feet, not in your way).
 */
export function resolve(x: number, z: number, radius: number, index: ObstacleIndex, below?: (f: number[]) => boolean): { x: number; z: number } {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return { x, z }; // (its cell loop would never end)
  let p = { x, z };
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    const seen = new Set<number[]>();
    const c0x = Math.floor((p.x - radius) / index.size);
    const c1x = Math.floor((p.x + radius) / index.size);
    const c0z = Math.floor((p.z - radius) / index.size);
    const c1z = Math.floor((p.z + radius) / index.size);
    for (let cx = c0x; cx <= c1x; cx++) {
      for (let cz = c0z; cz <= c1z; cz++) {
        for (const f of index.chunks.get(tileKey(cx, cz)) ?? []) {
          if (seen.has(f)) continue;
          seen.add(f);
          if (below?.(f)) continue;
          const out = pushOut(p.x, p.z, radius, f);
          if (out) {
            p = out;
            moved = true;
          }
        }
      }
    }
    if (!moved) break;
  }
  return p;
}

/**
 * Footprints with the height of their tops, looked up by place: what an aircraft flies into (a building's
 * roof, the castle's walls), where a footprint alone (a fence, a tree's trunk) says nothing of how high.
 */
export type TopIndex = { cells: Map<string, { f: number[]; top: number }[]>; size: number };

export function buildTopIndex(footprints: number[][], tops: number[], size: number): TopIndex {
  const cells = new Map<string, { f: number[]; top: number }[]>();
  footprints.forEach((f, k) => {
    const top = tops[k];
    if (!Number.isFinite(top)) return;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < f.length; i += 2) {
      x0 = Math.min(x0, f[i]);
      x1 = Math.max(x1, f[i]);
      z0 = Math.min(z0, f[i + 1]);
      z1 = Math.max(z1, f[i + 1]);
    }
    for (let cx = Math.floor(x0 / size); cx <= Math.floor(x1 / size); cx++)
      for (let cz = Math.floor(z0 / size); cz <= Math.floor(z1 / size); cz++) {
        const key = tileKey(cx, cz);
        const list = cells.get(key);
        if (list) list.push({ f, top });
        else cells.set(key, [{ f, top }]);
      }
  });
  return { cells, size };
}

/** The highest top of any footprint within `radius` of (x, z), or -Infinity if there's none. */
/**
 * The top you stand on at (x, z) with your feet at `feet`: a building's or the castle's under you, if you're up
 * on it (a step below your feet or less: come down onto it, or walked along it), else -Infinity (the ground).
 */
export function topUnder(x: number, z: number, feet: number, tops: TopIndex | undefined): number {
  if (!tops) return -Infinity;
  const top = topNear(x, z, 0, tops);
  return top <= feet + STEP_UP ? top : -Infinity;
}

/** Each footprint's top, by footprint: for `resolve`'s `below` (what you're up on isn't in your way). */
export const topsByFootprint = (footprints: number[][], tops: number[]) => new Map(footprints.map((f, k) => [f, tops[k]] as const));

/** For `resolve`: the footprints whose tops are under feet at `feet` (you're up on them). */
export const underFeet = (topOf: Map<number[], number>, feet: number) => (f: number[]) => (topOf.get(f) ?? Infinity) <= feet + STEP_UP;

/** How tall you are: under a lintel higher than this over your feet, you walk on. */
export const HEADROOM = 1.8;

/** A passage (a cell open below for a path): its top, and its lintel, where its masonry starts. */
export type Passage = { top: number; lintel: number };

/**
 * For `resolve`, over the passages: those not in your way with your feet at `feet`, under their lintel or up
 * on their top. In between (up on the walls beside one, its masonry before you) it stops you as a wall would.
 */
export const passageClear = (passages: Map<number[], Passage>, feet: number) => (f: number[]) => {
  const p = passages.get(f);
  return !p || feet + HEADROOM <= p.lintel || p.top <= feet + STEP_UP;
};

export function topNear(x: number, z: number, radius: number, index: TopIndex): number {
  let best = -Infinity;
  const seen = new Set<number[]>();
  for (let cx = Math.floor((x - radius) / index.size); cx <= Math.floor((x + radius) / index.size); cx++)
    for (let cz = Math.floor((z - radius) / index.size); cz <= Math.floor((z + radius) / index.size); cz++)
      for (const { f, top } of index.cells.get(tileKey(cx, cz)) ?? []) {
        if (top <= best || seen.has(f)) continue;
        seen.add(f);
        if (insideOrNear(f, x, z, radius)) best = top;
      }
  return best;
}

function insideOrNear(f: number[], x: number, z: number, radius: number): boolean {
  let inside = false;
  const n = f.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = f[i * 2], zi = f[i * 2 + 1], xj = f[j * 2], zj = f[j * 2 + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    const ex = xj - xi, ez = zj - zi, len2 = ex * ex + ez * ez;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - xi) * ex + (z - zi) * ez) / len2));
    if (Math.hypot(x - xi - ex * t, z - zi - ez * t) <= radius) return true;
  }
  return inside;
}
