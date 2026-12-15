// Terraces as houses: a row of houses mapped as one long building (OpenStreetMap often has a whole terrace as a
// single way) split into its houses, each with its own door, floor, roof and rooms. The same in both games: the
// world splits them as it loads, and the bake writes them so for the ports.
import { type Building, rectangleOf } from "./buildings";

/** A terraced house's width round Harlech, metres (4.5 to 6 m): a row is split into houses about this wide. */
const HOUSE = 5.5;
/** What a row's mapped as: kinds of houses (not a shop, a pub or a chapel). */
const HOMES = new Set(["terrace", "house", "residential", "semidetached_house"]);
/** A building mapped only as a building (`yes`: most of Harlech) is taken for a row of houses only in a street of
 * them: this many others within NEIGHBOURHOOD metres (out in the fields it's a barn, a range of sheds), two storeys
 * high or more, and a house's depth. */
const STREET = 6;
const NEIGHBOURHOOD = 35;
const TWO_STOREYS = 5;
const HOUSE_DEPTH: [number, number] = [5, 10];

/**
 * `buildings` with each row of houses split into its houses: a building mapped as a terrace, or a home whose
 * footprint is a long rectangle (11 m or more, at least 1.8 times as long as it's deep, 4.5 to 12 m deep), or one
 * mapped only as a building that's such a row in a street of others (STREET: 5 to 10 m deep, two storeys), not
 * named (a named one is a single place: Plas Newydd, a hotel). Each house a slice of the row, as wide as the row
 * divides evenly near HOUSE; its door on the row's street side (its mapped door's), off-centre (in mirrored pairs,
 * as terraces are built); its ridge along the row; its id the row's times 100, plus its number.
 */
export function splitTerraces(buildings: Building[]): Building[] {
  const out: Building[] = [];
  const inStreet = streetCounter(buildings);
  for (const b of buildings) {
    const houses = split(b, b.kind === "yes" ? inStreet(b) : false);
    if (houses) out.push(...houses);
    else out.push(b);
  }
  return out;
}

/** Whether a building stands in a street: STREET others or more with their middles within NEIGHBOURHOOD of its. */
function streetCounter(buildings: Building[]): (b: Building) => boolean {
  const middle = (b: Building) => {
    let x = 0, z = 0;
    for (let i = 0; i < b.points.length; i += 2) {
      x += b.points[i];
      z += b.points[i + 1];
    }
    return [x / (b.points.length / 2), z / (b.points.length / 2)];
  };
  const cells = new Map<string, number[][]>();
  for (const b of buildings) {
    const m = middle(b);
    const key = `${Math.floor(m[0] / NEIGHBOURHOOD)},${Math.floor(m[1] / NEIGHBOURHOOD)}`;
    (cells.get(key) ?? cells.set(key, []).get(key)!).push(m);
  }
  return (b) => {
    const [x, z] = middle(b);
    const ci = Math.floor(x / NEIGHBOURHOOD), cj = Math.floor(z / NEIGHBOURHOOD);
    let n = -1; // (itself)
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++)
        for (const m of cells.get(`${i},${j}`) ?? []) if (Math.hypot(m[0] - x, m[1] - z) <= NEIGHBOURHOOD) n++;
    return n >= STREET;
  };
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
