
/**
 * Solid footprints (flattened x, z corners, not closed), found by chunk: the large in chunks of `size`, the
 * small (a metre across or less: the castle's cells, tree trunks, lampposts) in FINE ones of their own, so a
 * step by the castle checks the few cells round it, not the thousands in its chunk.
 */
export type ObstacleIndex = {
  size: number;
  chunks: Map<number, number[][]>;
  fine: Map<number, number[][]>;
  /** Those passed over (a jump's index: the fences), the cells shared with the index of everything. */
  except?: Set<number[]>;
  felled?: Set<number[]>;
};

/** A cell's key in the indices: a number (cheaper to hold than a string, at a county's millions of cells), good to
 * a million cells either way of the origin. */
const cellKey = (cx: number, cz: number) => (cx + 1048576) * 2097152 + (cz + 1048576);

/** The chunks the solids are found by (the ports pass the same): a step checks the few dozen footprints round
 * it, not a whole tile's thousands. */
export const SOLID_CHUNK = 32;
/** The small footprints' chunks, metres (each filed in every one it's in: filed by its middle alone, in 2 or 4 m
 * chunks looked through further round, the castle's steps measured 1-2.5 ms a frame slower, for 56 MB less). */
const FINE = 2;
/** How far across a footprint may be and still go in the fine chunks. */
const SMALL = 1.01;

export function buildObstacleIndex(footprints: number[][], size: number): ObstacleIndex {
  const index: ObstacleIndex = { size, chunks: new Map(), fine: new Map(), felled: new Set() };
  addToIndex(index, footprints);
  return index;
}

/** The cells a footprint is filed under, by `each(map, key)`: the fine ones for a small footprint, else the chunks. */
function eachCell<T>(f: ArrayLike<number>, size: number, chunks: Map<number, T[]>, fine: Map<number, T[]>, each: (map: Map<number, T[]>, key: number) => void): void {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < f.length; i += 2) {
    x0 = Math.min(x0, f[i]);
    x1 = Math.max(x1, f[i]);
    z0 = Math.min(z0, f[i + 1]);
    z1 = Math.max(z1, f[i + 1]);
  }
  const small = x1 - x0 <= SMALL && z1 - z0 <= SMALL;
  const into = small ? fine : chunks;
  const s = small ? FINE : size;
  for (let cx = Math.floor(x0 / s); cx <= Math.floor(x1 / s); cx++) for (let cz = Math.floor(z0 / s); cz <= Math.floor(z1 / s); cz++) each(into, cellKey(cx, cz));
}

/** Footprints filed in an index (those of a sector come). */
export function addToIndex(index: ObstacleIndex, footprints: number[][]): void {
  for (const f of footprints)
    eachCell(f, index.size, index.chunks, index.fine, (map, key) => {
      const list = map.get(key);
      if (list) list.push(f);
      else map.set(key, [f]);
    });
}

/** Footprints taken out of the cells they were filed in (those of a sector gone): each cell gone through once. */
function unfile<T>(size: number, chunks: Map<number, T[]>, fine: Map<number, T[]>, footprints: number[][], of: (t: T) => number[]): void {
  const gone = new Map<Map<number, T[]>, Map<number, Set<number[]>>>([[chunks, new Map()], [fine, new Map()]]);
  for (const f of footprints)
    eachCell(f, size, chunks, fine, (map, key) => {
      const byKey = gone.get(map)!;
      const set = byKey.get(key);
      if (set) set.add(f);
      else byKey.set(key, new Set([f]));
    });
  for (const [map, byKey] of gone)
    for (const [key, set] of byKey) {
      const list = map.get(key);
      if (!list) continue;
      const kept = list.filter((t) => !set.has(of(t)));
      if (kept.length) map.set(key, kept);
      else map.delete(key);
    }
}
export function removeFromIndex(index: ObstacleIndex, footprints: number[][]): void {
  unfile(index.size, index.chunks, index.fine, footprints, (f) => f);
}

/** Each footprint whose chunk meets the box x0..x1, z0..z1, once (`seen` holds those already given). */
export function eachNear(index: ObstacleIndex, x0: number, z0: number, x1: number, z1: number, seen: Set<number[]>, each: (f: number[]) => void): void {
  for (const [map, s] of [[index.chunks, index.size], [index.fine, FINE]] as const)
    for (let cx = Math.floor(x0 / s); cx <= Math.floor(x1 / s); cx++)
      for (let cz = Math.floor(z0 / s); cz <= Math.floor(z1 / s); cz++)
        for (const f of map.get(cellKey(cx, cz)) ?? []) {
          if (seen.has(f) || index.except?.has(f) || index.felled?.has(f)) continue;
          seen.add(f);
          each(f);
        }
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
    const at = p;
    eachNear(index, at.x - radius, at.z - radius, at.x + radius, at.z + radius, new Set(), (f) => {
      if (below?.(f)) return;
      const out = pushOut(p.x, p.z, radius, f);
      if (out) {
        p = out;
        moved = true;
      }
    });
    if (!moved) break;
  }
  return p;
}

/**
 * Footprints with the height of their tops, looked up by place: what an aircraft flies into (a building's
 * roof, the castle's walls), where a footprint alone (a fence, a tree's trunk) says nothing of how high.
 */
export type TopIndex = { cells: Map<number, { f: number[]; top: number }[]>; fine: Map<number, { f: number[]; top: number }[]>; size: number };

export function buildTopIndex(footprints: number[][], tops: number[], size: number): TopIndex {
  const index: TopIndex = { cells: new Map(), fine: new Map(), size };
  addTops(index, footprints, tops);
  return index;
}

/** Footprints with their tops filed in a top index (a footprint with no finite top isn't). */
export function addTops(index: TopIndex, footprints: number[][], tops: number[]): void {
  footprints.forEach((f, k) => {
    const top = tops[k];
    if (!Number.isFinite(top)) return;
    // (the small, the castle's cells, in fine chunks of their own: as the obstacles')
    eachCell(f, index.size, index.cells, index.fine, (map, key) => {
      const list = map.get(key);
      if (list) list.push({ f, top });
      else map.set(key, [{ f, top }]);
    });
  });
}
export function removeTops(index: TopIndex, footprints: number[][]): void {
  unfile(index.size, index.cells, index.fine, footprints, (t) => t.f);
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

/** How tall you are: a lintel higher than this over your feet, you walk under. */
export const HEADROOM = 1.8;

/**
 * A solid as a block: where its masonry starts (-Infinity: from the ground; a passage's or an arch's lintel)
 * and its top. What the world draws is what's solid: a building to its roof, the castle's columns.
 */
export type Span = { bottom: number; top: number };
/** The blocks' spans, by footprint. A footprint with none (a wall, a fence, a tree's trunk) is solid all the way up. */
export type Spans = Map<number[], Span>;

/**
 * Whether a solid is in the way of a body with its feet at `feet`: its block overlaps you from a step over
 * your feet (lower, you step or stand on it) to your head (higher, you walk under it).
 */
export const inTheWay = (spans: Spans, feet: number) => (f: number[]) => {
  const s = spans.get(f);
  return !s || (s.bottom < feet + HEADROOM && s.top > feet + STEP_UP);
};

/** Whether a circle at (x, z) overlaps any footprint `blocks` says is in the way. */
function overlapsAny(x: number, z: number, radius: number, index: ObstacleIndex, blocks: (f: number[]) => boolean): boolean {
  let hit = false;
  eachNear(index, x - radius, z - radius, x + radius, z + radius, new Set(), (f) => {
    if (!hit && blocks(f) && pushOut(x, z, radius, f)) hit = true;
  });
  return hit;
}

/**
 * A body of `radius` with its feet at `feet`, moving from `from` (where it stood, clear) towards `to`: pushed
 * clear of what's in its way, and judged as one move: if that still leaves it in a solid (a wall made of many
 * small blocks pushes it along their seams, not out), it slides along the wall, else stays where it was.
 */
export function moveBody(from: { x: number; z: number } | undefined, to: { x: number; z: number }, radius: number, index: ObstacleIndex, spans: Spans, feet: number, clearance = 0): { x: number; z: number } {
  const solid = inTheWay(spans, feet);
  const blocks = clearance > 2 ? (f: number[]) => spans.has(f) ? solid(f) : clearance < 12 && f.length === 8 && Math.abs(f[2]-f[0]-0.44) < 0.018 : solid;
  const pass = (f: number[]) => !blocks(f);
  const clear = (p: { x: number; z: number }) => !overlapsAny(p.x, p.z, radius * 0.98, index, blocks);
  const p = resolve(to.x, to.z, radius, index, pass);
  if (!from || clear(p)) return p;
  for (const q of [resolve(to.x, from.z, radius, index, pass), resolve(from.x, to.z, radius, index, pass)]) if (clear(q)) return q;
  return clear(from) ? { ...from } : p;
}

export function topNear(x: number, z: number, radius: number, index: TopIndex): number {
  let best = -Infinity;
  const seen = new Set<number[]>();
  for (const [map, s] of [[index.cells, index.size], [index.fine, FINE]] as const)
    for (let cx = Math.floor((x - radius) / s); cx <= Math.floor((x + radius) / s); cx++)
      for (let cz = Math.floor((z - radius) / s); cz <= Math.floor((z + radius) / s); cz++)
        for (const { f, top } of map.get(cellKey(cx, cz)) ?? []) {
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


/** Only the individual solid whose vertical span contains the aircraft can stop it. */
export function airContact(p: {x:number;y:number;z:number}, index: ObstacleIndex, spans: Spans) {
  const clear = resolve(p.x,p.z,2,index,f => {
    const span = spans.get(f);
    return !span || p.y >= span.top || p.y < span.bottom;
  });
  return Math.hypot(clear.x-p.x,clear.z-p.z) > 0.001 ? clear : undefined;
}
