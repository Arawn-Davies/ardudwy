/** Finding a way by road: for the rail replacement coach, from station to station. */

import { type Job, finish } from "../shared/slices";
import type { DriveGraph } from "./traffic";

export const nearestNode = (g: DriveGraph, x: number, z: number): number | undefined => finish(nearestJob(g, x, z));
/** The road point nearest (x, z), if there's one within `within` metres. */
function* nearestJob(g: DriveGraph, x: number, z: number, within = Infinity): Job<number | undefined> {
  let best: number | undefined;
  let bestD = within ** 2;
  for (let n = 0; n < g.count; n++) {
    if (n && n % 1500 === 0) yield;
    if (g.neighbours(n).length === 0) continue;
    const d = (g.x(n) - x) ** 2 + (g.z(n) - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

/** The shortest way by road between the road points nearest `from` and `to`, as points; undefined if none. */
export const routeBetween = (g: DriveGraph, from: { x: number; z: number }, to: { x: number; z: number }) => finish(routeJob(g, from, to));
/**
 * routeBetween a little at a time (slices.ts); no way at all if no road comes within `within` metres of either end.
 * Searched towards `to` first (a point's distance so far and what's left as the crow flies), not evenly all round.
 */
export function* routeJob(g: DriveGraph, from: { x: number; z: number }, to: { x: number; z: number }, within = Infinity): Job<{ x: number; z: number }[] | undefined> {
  const a = yield* nearestJob(g, from.x, from.z, within);
  const b = a === undefined ? undefined : yield* nearestJob(g, to.x, to.z, within);
  if (a === undefined || b === undefined) return undefined;
  const left = (n: number) => Math.hypot(g.x(n) - g.x(b), g.z(n) - g.z(b));
  const dist = new Map<number, number>([[a, 0]]);
  const prev = new Map<number, number>();
  // a binary heap of [distance by way of it, node, distance to it]
  const heap: [number, number, number][] = [[left(a), a, 0]];
  const push = (item: [number, number, number]) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  for (let seen = 1; heap.length; seen++) {
    if (seen % 60 === 0) yield;
    const [, n, d] = pop();
    if (n === b) break;
    if (d > (dist.get(n) ?? Infinity)) continue;
    for (const m of g.neighbours(n)) {
      const nd = d + Math.hypot(g.x(m) - g.x(n), g.z(m) - g.z(n));
      if (nd < (dist.get(m) ?? Infinity)) {
        dist.set(m, nd);
        prev.set(m, n);
        push([nd + left(m), m, nd]);
      }
    }
  }
  if (!dist.has(b)) return undefined;
  const path: { x: number; z: number }[] = [];
  for (let n: number | undefined = b; n !== undefined; n = prev.get(n)) path.push({ x: g.x(n), z: g.z(n) });
  return path.reverse();
}
