// The baked world (ports/build/world), read as the native game reads it: for the sweeps over the real data.
import { openSync, readFileSync, readSync } from "fs";

export const WORLD = "ports/build/world/";

/** The baked floor (floor.bin), as the native game reads it: the ground under the castle. */
export function bakedFloor() {
  const f = JSON.parse(readFileSync(WORLD + "pack.json", "utf8")).floor;
  const n = f.samples;
  // (a tile at a time, as it's asked for: a county's floor is 4.6 GB, more than Node reads whole)
  const file = openSync(WORLD + f.file, "r");
  const grids = new Map<number, Uint16Array>();
  const gridOf = (k: number) => {
    let g = grids.get(k);
    if (!g) {
      g = new Uint16Array(n * n);
      readSync(file, g, 0, g.byteLength, k * g.byteLength);
      grids.set(k, g);
    }
    return g;
  };
  const index = new Map<string, number>(f.tiles.map(([tx, tz]: [number, number], k: number) => [`${tx},${tz}`, k]));
  return (x: number, z: number) => {
    const tx = Math.floor(x / f.tileSize), tz = Math.floor(z / f.tileSize);
    const k = index.get(`${tx},${tz}`);
    if (k === undefined) return 0;
    const fx = (x - tx * f.tileSize) / f.step, fz = (z - tz * f.tileSize) / f.step;
    const i = Math.min(Math.floor(fx), n - 2), j = Math.min(Math.floor(fz), n - 2);
    const u = fx - i, v = fz - j;
    const grid = gridOf(k);
    const h = (a: number, b: number) => grid[b * n + a] * f.height.scale + f.height.offset;
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
  };
}
