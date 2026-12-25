import { type GardenRow, gardenPlots } from "./gardens";
import { shutGardens } from "./gardenWalk";
import { inPoly } from "./publicLand";

/** Whether (x, z) is in one of `houses` (their outlines, filed by square). */
export function houseAt(houses: number[][]) {
  const CELL = 16, cells = new Map<string, number[][]>();
  for (const p of houses) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      x0 = Math.min(x0, p[i]), x1 = Math.max(x1, p[i]);
      z0 = Math.min(z0, p[i + 1]), z1 = Math.max(z1, p[i + 1]);
    }
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
      for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const key = `${i}_${j}`, list = cells.get(key);
        if (list) list.push(p);
        else cells.set(key, [p]);
      }
  }
  return (x: number, z: number): boolean => (cells.get(`${Math.floor(x / CELL)}_${Math.floor(z / CELL)}`) ?? []).some((p) => inPoly(p, x, z));
}

/** How much of `outline` is in a house already (0 to 1). */
export function builtShare(outline: number[], house: (x: number, z: number) => boolean): number {
  const xs = outline.filter((_, i) => i % 2 === 0), zs = outline.filter((_, i) => i % 2 === 1);
  const x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, d = Math.max(...zs) - z0;
  let all = 0, built = 0;
  for (let i = 0.5; i < 12; i++)
    for (let j = 0.5; j < 12; j++) {
      const x = x0 + (w * i) / 12, z = z0 + (d * j) / 12;
      if (!inPoly(outline, x, z)) continue;
      all++;
      if (house(x, z)) built++;
    }
  return all ? built / all : 0;
}

/** More of a put-in house than this in a mapped one, and it's the same house twice. */
export const SAME_HOUSE = 0.15;

const STEP = 0.1;
const BACK = 4; // metres: how far behind its foot its house's wall may be
const LEAST = 3; // metres: a shorter garden isn't one

/** A garden cut for its house as mapped before, fitted to the houses now: from the wall there is, to its own far
 * fence or the first house in the way. Undefined where no house stands at its foot, or there's no room left. */
export function fitGarden(row: GardenRow, house: (x: number, z: number) => boolean): GardenRow | undefined {
  const { at } = gardenPlots(row);
  const across = [0.03, 0.2, 0.4, 0.6, 0.8, 0.97].map((k) => k * row.width);
  const built = (t: number) => across.some((s) => house(...at(s, t)));
  // the house's wall: the furthest out it comes, no more than half the plot
  let foot: number | undefined;
  for (let t = -BACK; t <= row.depth / 2; t += STEP) if (built(t)) foot = t;
  if (foot === undefined) return undefined;
  if (Math.abs(foot) < 2 * STEP) foot = 0;
  let end = foot + 2 * STEP;
  while (end < row.depth && !built(end)) end += STEP;
  end = end >= row.depth ? row.depth : end - 3 * STEP;
  if (foot === 0 && end === row.depth) return row;
  if (end - foot < LEAST) return undefined;
  const [x, z] = at(0, foot), mm = (v: number) => Math.round(v * 1000) / 1000;
  return { ...row, x: mm(x), z: mm(z), depth: mm(end - foot) };
}

/** Every garden fitted to `houses`; then any that can't be walked out of taken away, till all can. */
export function fitGardens(rows: GardenRow[], houses: number[][]): GardenRow[] {
  const house = houseAt(houses);
  let out = rows.map((r) => fitGarden(r, house)).filter((r) => r !== undefined);
  for (let shut = new Set(shutGardens(out, houses)); shut.size; shut = new Set(shutGardens(out, houses))) out = out.filter((r) => !shut.has(r));
  return out;
}
