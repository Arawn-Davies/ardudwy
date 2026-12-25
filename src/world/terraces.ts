// Terraces as houses: a row of houses mapped as one long building (OpenStreetMap often has a whole terrace as a
// single way) split into its houses, each with its own door, floor, roof and rooms. The same in both games: the
// world splits them as it loads, and the bake writes them so for the ports.
import { region } from "../region/active";
import { type Job, finish } from "../shared/slices";
import { cellKey } from "./barriers";
import { resolvedLook } from "../region/look";
import { type Building, rectangleOf } from "./buildings";

/** A terraced house's width (the region's; 4.5 to 6 m round Harlech), metres: a row is split into houses about this wide. */
const HOUSE = resolvedLook(region()).terraceHouse.width;
/** What a row's mapped as: kinds of houses (not a shop, a pub or a chapel). */
const HOMES = new Set(["terrace", "house", "residential", "semidetached_house"]);
/** A building mapped only as a building (`yes`: most of Harlech) is taken for a row of houses only in a street of
 * them: this many others within NEIGHBOURHOOD metres (out in the fields it's a barn, a range of sheds), two storeys
 * high or more, and a house's depth. */
const STREET = 6;
const NEIGHBOURHOOD = 35;
const TWO_STOREYS = 5;
const HOUSE_DEPTH: [number, number] = resolvedLook(region()).terraceHouse.depth; // (a LiDAR footprint takes in the back extensions)

/**
 * `buildings` with each row of houses split into its houses: a building mapped as a terrace, or a home whose
 * footprint is a long rectangle (11 m or more, at least 1.8 times as long as it's deep, 4.5 to 12 m deep), or one
 * mapped only as a building that's such a row in a street of others (STREET: 5 to 12.5 m deep, two storeys), not
 * named (a named one is a single place: Plas Newydd, a hotel). Each house a slice of the row, as wide as the row
 * divides evenly near HOUSE; its door on the row's street side (its mapped door's), off-centre (in mirrored pairs,
 * as terraces are built); its ridge along the row; its id the row's times 100, plus its number.
 */
export const splitTerraces = (buildings: Building[]): Building[] => finish(splitTerracesJob(buildings));

/** splitTerraces a few buildings at a time (slices.ts). */
export function* splitTerracesJob(buildings: Building[]): Job<Building[]> {
  const out: Building[] = [];
  const inStreet = yield* streetCounterJob(buildings);
  let done = 0;
  for (const b of buildings) {
    if (++done % 100 === 0) yield;
    const houses = split(b, b.kind === "yes" ? inStreet(b) : false);
    if (houses) out.push(...houses);
    else out.push(b);
  }
  return out;
}

/**
 * Whether a building stands in a street: STREET houses or more round it, counted from the buildings with their
 * middles within NEIGHBOURHOOD of its footprint, each as many houses as a row of its length would hold (an
 * estate mapped as a few long rows is a street of them; a farmyard's sheds are a house apiece). Its own houses
 * don't count: a long range alone in a field stays whole.
 */
function* streetCounterJob(buildings: Building[]): Job<(b: Building) => boolean> {
  const middle = (b: Building) => {
    let x = 0, z = 0;
    for (let i = 0; i < b.points.length; i += 2) {
      x += b.points[i];
      z += b.points[i + 1];
    }
    return [x / (b.points.length / 2), z / (b.points.length / 2)];
  };
  // (the houses' worth of each: a row's length over a house's width, if it's no deeper than a house)
  const worth = (b: Building) => {
    const p = b.points, n = p.length / 2;
    let long = 0, short = Infinity;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, e = Math.hypot(p[j * 2] - p[i * 2], p[j * 2 + 1] - p[i * 2 + 1]);
      long = Math.max(long, e);
      short = Math.min(short, e);
    }
    return n === 4 && short <= HOUSE_DEPTH[1] ? Math.max(1, Math.round(long / HOUSE)) : 1;
  };
  const cells = new Map<number, { b: Building; m: number[]; worth: number }[]>();
  const CELL = 100;
  let done = 0;
  for (const b of buildings) {
    if (++done % 200 === 0) yield;
    const m = middle(b);
    const key = cellKey(Math.floor(m[0] / CELL), Math.floor(m[1] / CELL));
    (cells.get(key) ?? cells.set(key, []).get(key)!).push({ b, m, worth: worth(b) });
  }
  return (b) => {
    const [x, z] = middle(b);
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    let n = 0;
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++)
        for (const o of cells.get(cellKey(i, j)) ?? []) if (o.b !== b && distanceTo(b.points, o.m[0], o.m[1]) <= NEIGHBOURHOOD) n += o.worth;
    return n >= STREET;
  };
}

/** How far (x, z) is from the footprint `p` (0 inside it). */
function distanceTo(p: number[], x: number, z: number): number {
  const n = p.length / 2;
  let inside = false, best = Infinity;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = p[i * 2], zi = p[i * 2 + 1], xj = p[j * 2], zj = p[j * 2 + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    const dx = xj - xi, dz = zj - zi, l = dx * dx + dz * dz;
    const t = l ? Math.max(0, Math.min(1, ((x - xi) * dx + (z - zi) * dz) / l)) : 0;
    best = Math.min(best, Math.hypot(xi + t * dx - x, zi + t * dz - z));
  }
  return inside ? 0 : best;
}

function split(b: Building, inStreet: boolean): Building[] | undefined {
  const yes = b.kind === "yes" && inStreet && b.top - b.base >= TWO_STOREYS;
  if (!(HOMES.has(b.kind ?? "") || yes) || b.name || b.ridge) return undefined; // (a house of a row already: its ridge is the row's)
  const n = b.points.length / 2;
  if (n < 4 || n > 12) return undefined;
  const px = (i: number) => b.points[(i % n) * 2];
  const pz = (i: number) => b.points[(i % n) * 2 + 1];
  let area = 0;
  for (let i = 0; i < n; i++) area += px(i) * pz(i + 1) - px(i + 1) * pz(i);
  area /= 2;
  const r = rectangleOf(px, pz, n, area);
  const length = r.a1 - r.a0, depth = r.b1 - r.b0;
  if (r.fill < 0.92) return undefined; // (an L or a T: not a plain row)
  const [shallow, deep] = yes ? HOUSE_DEPTH : [4.5, 12];
  const row = b.kind === "terrace" ? length >= 9 : length >= 11 && length >= 1.8 * depth && depth >= shallow && depth <= deep;
  if (!row) return undefined;
  const count = Math.max(2, Math.min(12, Math.round(length / HOUSE)));
  const w = length / count;
  // the street side: the long side its door's on (else the far side, b1)
  const front = b.door ? (Math.abs(local(r, b.door[0], b.door[1]).b - r.b0) < Math.abs(local(r, b.door[0], b.door[1]).b - r.b1) ? r.b0 : r.b1) : r.b1;
  const corner = (a: number, bb: number) => {
    const [x, , z] = r.at(a, bb, 0);
    return [x, z];
  };
  const houses: Building[] = [];
  for (let k = 0; k < count; k++) {
    const a0 = r.a0 + k * w, a1 = a0 + w;
    let points = [...corner(a0, r.b0), ...corner(a1, r.b0), ...corner(a1, r.b1), ...corner(a0, r.b1)];
    if (Math.sign(signedArea(points)) !== Math.sign(area)) points = reverse(points);
    const side = k % 2 === 0 ? 0.3 : 0.7; // (doors in mirrored pairs: next to the party wall they share)
    const [dx, dz] = corner(a0 + w * side, front);
    const { name: _name, ...rest } = b;
    houses.push({ ...rest, id: b.id >= 0 ? b.id * 100 + k + 1 : b.id * 100 - k - 1, points, door: [dx, dz], ridge: [r.u[0], r.u[2]] });
  }
  return houses;
}

/** (x, z) in `r`'s own axes: along it (a) and across it (b). */
function local(r: ReturnType<typeof rectangleOf>, x: number, z: number) {
  return { a: x * r.u[0] + z * r.u[2], b: x * r.v[0] + z * r.v[2] };
}

function signedArea(p: number[]) {
  let s = 0;
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length;
    s += p[i] * p[j + 1] - p[j] * p[i + 1];
  }
  return s / 2;
}

function reverse(p: number[]) {
  const out: number[] = [];
  for (let i = p.length - 2; i >= 0; i -= 2) out.push(p[i], p[i + 1]);
  return out;
}
