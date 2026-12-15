/**
 * Harlech castle as it's built, over the survey's heights (which give only its tops): its wall-walks, the
 * openings through it (arched) and the stairs up to the walks, from G.T. Clark's measured description (1884)
 * and the old plans (docs/castle-reference.md). In the game's coordinates: x east, z south, metres; heights of
 * openings above the ground under them. Laid onto the castle's grid as it loads (world.ts), the same for the
 * web game and the ports' bake: every cell a block from its bottom (the ground, or the arch over an opening)
 * to its top, drawn and solid alike (obstacles.ts).
 */

export type CastleGrid = { x: number; z: number; cols: number; rows: number; cell: number; heights: Float32Array };
type Point = { x: number; z: number };

/** An opening through the masonry (a gate passage, a postern): its centre line, width, and its arch's
 * springing and crown over the ground. */
export type Opening = { name: string; source: string; from: Point; to: Point; width: number; springing: number; crown: number };
/** A flight of an open stair: where its first tread's middle is, which way it climbs, how many treads. */
export type Flight = { from: Point; towards: "north" | "south" | "east" | "west"; treads: number };
/** An open stair against the walls, in flights, up to the wall-walk at `arrives`. */
export type Stair = { name: string; source: string; width: number; flights: Flight[]; arrives: Point };
/** A wall-walk: a level strip along a curtain (centre line and width), its parapet's height above it. */
export type Walk = { name: string; source: string; from: Point; to: Point; width: number; parapet: number };

/** A tread's depth, and the most a riser may be: the walker takes it as a stair, not a cliff (walker.ts:
 * MAX_CLIMB 1.1 over LOOK_AHEAD 0.6 m, two risers at most in that). */
export const TREAD = 0.5;
export const MAX_RISE = 0.33;
/** Masonry an arch needs over it: a wall lower than its crown and this is cut through instead. */
const ARCH_DEPTH = 0.5;

const CLARK = "G.T. Clark, Mediaeval Military Architecture in England vol. 2 (1884), Harlech Castle";

/** Harlech, as built. */
export const HARLECH: { walks: Walk[]; openings: Opening[]; stairs: Stair[] } = {
  // the curtains' wall-walks, 5-6 ft wide behind a 3 ft parapet (here from the inner face to the parapet)
  walks: [
    { name: "the south curtain's walk", source: `${CLARK}: wall-walk 5-6 ft wide behind a 3 ft parapet`, from: { x: -20, z: 29.25 }, to: { x: 15, z: 29.25 }, width: 2.5, parapet: 1 },
    { name: "the east curtain's walk (south)", source: `${CLARK}: wall-walk 5-6 ft wide behind a 3 ft parapet`, from: { x: 16.75, z: 15 }, to: { x: 16.75, z: 28 }, width: 1.5, parapet: 1 },
    { name: "the north curtain's walk", source: `${CLARK}: wall-walk 5-6 ft wide behind a 3 ft parapet`, from: { x: -20, z: -22 }, to: { x: 15, z: -22 }, width: 2, parapet: 1 },
  ],
  openings: [
    // 54 ft by 8 ft through the gatehouse, from the ward to the outer portal; its height isn't recorded: arched
    // from 3 m to 4.5 m (an estimate)
    { name: "the gate passage", source: `${CLARK}: gate passage 54 x 8 ft; height not recorded (estimated)`, from: { x: 3, z: 2 }, to: { x: 27, z: 2 }, width: 2.44, springing: 3, crown: 4.5 },
    // the segmental-arched postern in the middle of the north curtain (no portcullis); its size estimated
    { name: "the north postern", source: `${CLARK}: a segmental-arched postern mid north curtain; size estimated`, from: { x: 0.5, z: -18 }, to: { x: 0.5, z: -27 }, width: 1.5, springing: 2, crown: 2.7 },
  ],
  stairs: [
    // up the inner face of the east curtain, then on up the south curtain's to its walk
    {
      name: "the stair to the south walk",
      source: `${CLARK}: an open stair on corbels up the inner face of the east curtain, then the south curtain's, to the wall-walk`,
      // (1.5 m wide: the first flight against the east curtain's face, x 16; the second against the south
      // curtain's, z 28, its head at the walk; each turn's tread meeting the next)
      width: 1.5,
      flights: [
        { from: { x: 15.25, z: 15.25 }, towards: "south", treads: 24 },
        { from: { x: 14.25, z: 27.25 }, towards: "west", treads: 13 },
      ],
      arrives: { x: 8.25, z: 28.75 },
    },
  ],
};

/** The grid at half its cell: each cell four of the same height (finer steps for arches and stairs). */
export function refine(g: CastleGrid): CastleGrid {
  const cols = g.cols * 2, rows = g.rows * 2;
  const heights = new Float32Array(cols * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) heights[j * cols + i] = g.heights[(j >> 1) * g.cols + (i >> 1)];
  return { x: g.x, z: g.z, cols, rows, cell: g.cell / 2, heights };
}

/** Each cell whose middle `inside` takes, by index, with its middle. */
function cellsWhere(g: CastleGrid, inside: (x: number, z: number) => boolean, each: (k: number, x: number, z: number) => void) {
  for (let j = 0; j < g.rows; j++)
    for (let i = 0; i < g.cols; i++) {
      const x = g.x + (i + 0.5) * g.cell, z = g.z + (j + 0.5) * g.cell;
      if (inside(x, z)) each(j * g.cols + i, x, z);
    }
}

/** How far (x, z) is along a centre line (0 to 1 on it) and from it. */
function onLine(a: Point, b: Point, x: number, z: number) {
  const ex = b.x - a.x, ez = b.z - a.z;
  const len2 = ex * ex + ez * ez || 1;
  const t = ((x - a.x) * ex + (z - a.z) * ez) / len2;
  return { t, off: Math.abs((x - a.x) * ez - (z - a.z) * ex) / Math.sqrt(len2) };
}

/** The wall-walks: each strip levelled `parapet` under the median of its surveyed tops (the parapet beside it
 * left as surveyed). In place. */
export function carveWalks(g: CastleGrid, walks: Walk[]): void {
  for (const w of walks) {
    const inStrip = (x: number, z: number) => {
      const { t, off } = onLine(w.from, w.to, x, z);
      return t >= 0 && t <= 1 && off < w.width / 2;
    };
    const tops: number[] = [];
    cellsWhere(g, inStrip, (k) => Number.isNaN(g.heights[k]) || tops.push(g.heights[k]));
    if (!tops.length) continue;
    tops.sort((a, b) => a - b);
    const level = tops[Math.floor(tops.length / 2)] - w.parapet;
    cellsWhere(g, inStrip, (k) => {
      if (!Number.isNaN(g.heights[k])) g.heights[k] = level;
    });
  }
}

/**
 * The openings: each cell under one has its masonry raised to the arch over it there (a half-ellipse from the
 * springing at its sides to the crown in its middle, over the ground there), or cut through where it's too low
 * to carry the arch. The masonry's bottoms, by cell (-Infinity: down to the ground); the heights in place.
 */
export function archOver(g: CastleGrid, openings: Opening[], ground: (x: number, z: number) => number): Float32Array {
  const bottoms = new Float32Array(g.cols * g.rows).fill(-Infinity);
  for (const o of openings) {
    const half = o.width / 2;
    cellsWhere(
      g,
      (x, z) => {
        const { t, off } = onLine(o.from, o.to, x, z);
        return t >= 0 && t <= 1 && off < half;
      },
      (k, x, z) => {
        if (Number.isNaN(g.heights[k])) return;
        const { off } = onLine(o.from, o.to, x, z);
        const arch = ground(x, z) + o.springing + (o.crown - o.springing) * Math.sqrt(1 - (off / half) ** 2);
        if (arch >= g.heights[k] - ARCH_DEPTH) {
          g.heights[k] = NaN;
          bottoms[k] = -Infinity;
        } else bottoms[k] = Math.max(bottoms[k], arch);
      },
    );
  }
  return bottoms;
}

const STEP_TO: Record<Flight["towards"], Point> = { north: { x: 0, z: -1 }, south: { x: 0, z: 1 }, east: { x: 1, z: 0 }, west: { x: -1, z: 0 } };

/**
 * The stairs: treads laid as masonry from the ground at the first to the wall-walk's height at `arrives`, in
 * even risers (no more than MAX_RISE: else it throws, too steep to walk). A tread never cuts masonry already
 * higher than it (the wall it stands against). In place.
 */
export function layStairs(g: CastleGrid, stairs: Stair[], ground: (x: number, z: number) => number): void {
  for (const s of stairs) {
    const ai = Math.floor((s.arrives.x - g.x) / g.cell), aj = Math.floor((s.arrives.z - g.z) / g.cell);
    const target = ai >= 0 && aj >= 0 && ai < g.cols && aj < g.rows ? g.heights[aj * g.cols + ai] : NaN;
    if (Number.isNaN(target)) throw new Error(`${s.name}: nothing to arrive on at ${s.arrives.x}, ${s.arrives.z}`);
    const start = ground(s.flights[0].from.x, s.flights[0].from.z);
    const total = s.flights.reduce((n, f) => n + f.treads, 0);
    const rise = (target - start) / total;
    if (rise > MAX_RISE) throw new Error(`${s.name}: too steep to walk up (${rise.toFixed(2)} m a tread)`);
    let n = 0;
    for (const f of s.flights) {
      const d = STEP_TO[f.towards];
      for (let k = 0; k < f.treads; k++) {
        n++;
        const cx = f.from.x + d.x * k * TREAD, cz = f.from.z + d.z * k * TREAD;
        const height = start + rise * n;
        // (the tread: TREAD deep along the flight, `width` across it)
        const halfAlong = TREAD / 2, halfAcross = s.width / 2;
        cellsWhere(
          g,
          (x, z) => Math.abs((x - cx) * d.x + (z - cz) * d.z) < halfAlong && Math.abs((x - cx) * d.z - (z - cz) * d.x) < halfAcross,
          (key) => {
            if (Number.isNaN(g.heights[key]) || g.heights[key] < height) g.heights[key] = height;
          },
        );
      }
    }
  }
}
