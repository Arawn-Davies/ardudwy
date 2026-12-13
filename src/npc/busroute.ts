/** Finding a way by road: for the rail replacement coach, from station to station. */

import type { DriveGraph } from "./traffic";

export function nearestNode(g: DriveGraph, x: number, z: number): number | undefined {
  let best: number | undefined;
  let bestD = Infinity;
  for (let n = 0; n < g.count; n++) {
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
export function routeBetween(g: DriveGraph, from: { x: number; z: number }, to: { x: number; z: number }): { x: number; z: number }[] | undefined {
  const a = nearestNode(g, from.x, from.z);
  const b = nearestNode(g, to.x, to.z);
  if (a === undefined || b === undefined) return undefined;
  const dist = new Map<number, number>([[a, 0]]);
  const prev = new Map<number, number>();
  // a binary heap of [distance, node]
  const heap: [number, number][] = [[0, a]];
  const push = (item: [number, number]) => {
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
  while (heap.length) {
    const [d, n] = pop();
    if (n === b) break;
    if (d > (dist.get(n) ?? Infinity)) continue;
    for (const m of g.neighbours(n)) {
      const nd = d + Math.hypot(g.x(m) - g.x(n), g.z(m) - g.z(n));
      if (nd < (dist.get(m) ?? Infinity)) {
        dist.set(m, nd);
        prev.set(m, n);
        push([nd, m]);
      }
    }
  }
  if (!dist.has(b)) return undefined;
  const path: { x: number; z: number }[] = [];
  for (let n: number | undefined = b; n !== undefined; n = prev.get(n)) path.push({ x: g.x(n), z: g.z(n) });
  return path.reverse();
}
