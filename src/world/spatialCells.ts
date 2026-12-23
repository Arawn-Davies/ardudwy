/** A static list in source order, indexed once per streamed snapshot. Large
 * polygons stay in a short separate list so one coast cannot fill the grid. */
export type Bounds = { x0: number; z0: number; x1: number; z1: number };

export function boundsOf(points: number[]): Bounds {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < points.length; i += 2) {
    x0 = Math.min(x0, points[i]);
    x1 = Math.max(x1, points[i]);
    z0 = Math.min(z0, points[i + 1]);
    z1 = Math.max(z1, points[i + 1]);
  }
  return { x0, z0, x1, z1 };
}

export function around(x: number, z: number, r: number): Bounds {
  return { x0: x - r, x1: x + r, z0: z - r, z1: z + r };
}

export function spatialCells<T>(size: number, bounds: (item: T) => Bounds | undefined) {
  const cache = new WeakMap<T[], { length: number; cells: Map<string, number[]>; wide: number[] }>();
  const cell = (v: number) => Math.floor(v / size);
  function build(list: T[]) {
    const cells = new Map<string, number[]>(), wide: number[] = [];
    list.forEach((item, i) => {
      const b = bounds(item);
      if (!b) return;
      const x0 = cell(b.x0), x1 = cell(b.x1), z0 = cell(b.z0), z1 = cell(b.z1);
      const count = (x1 - x0 + 1) * (z1 - z0 + 1);
      if (!Number.isFinite(count) || count > 64) return void wide.push(i);
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const key = x + "_" + z;
        let indices = cells.get(key);
        if (!indices) cells.set(key, indices = []);
        indices.push(i);
      }
    });
    const index = { cells, wide, length: list.length };
    cache.set(list, index);
    return index;
  }
  return (list: T[], x: number, z: number, radius = 0): T[] => {
    if (list.length < 64) return list;
    const previous = cache.get(list);
    const { cells, wide } = previous?.length === list.length ? previous : build(list);
    const x0 = cell(x - radius), x1 = cell(x + radius), z0 = cell(z - radius), z1 = cell(z + radius);
    if (x0 === x1 && z0 === z1 && !wide.length) return (cells.get(x0 + "_" + z0) ?? []).map((i) => list[i]);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 4096) return list;
    const seen = new Set(wide);
    for (let a = x0; a <= x1; a++) for (let b = z0; b <= z1; b++) {
      const indices = cells.get(a + "_" + b);
      if (indices) for (const i of indices) seen.add(i);
    }
    return [...seen].sort((a, b) => a - b).map((i) => list[i]);
  };
}
