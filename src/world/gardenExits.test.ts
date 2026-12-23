// @ts-expect-error (the game has no node types; its tests run in node)
import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { gardenPlots } from "./gardens";
import { leicestershire } from "../../regions/leicestershire";

/** The owner's rule: no enclosure without a way out. The whole neighbourhood on a grid, walked from outside it. */
const CELL = 0.125, WALKER = 0.25, FENCE = 0.12;

function walked(lines: number[][], solids: number[][], box: { x0: number; z0: number; x1: number; z1: number }) {
  const w = Math.ceil((box.x1 - box.x0) / CELL), h = Math.ceil((box.z1 - box.z0) / CELL);
  const grid = new Uint8Array(w * h); // 1 blocked, 2 walked
  const col = (x: number) => Math.floor((x - box.x0) / CELL), row = (z: number) => Math.floor((z - box.z0) / CELL);
  const block = (ax: number, az: number, bx: number, bz: number, r: number) => {
    const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz;
    for (let j = Math.max(0, row(Math.min(az, bz) - r)); j <= Math.min(h - 1, row(Math.max(az, bz) + r)); j++)
      for (let i = Math.max(0, col(Math.min(ax, bx) - r)); i <= Math.min(w - 1, col(Math.max(ax, bx) + r)); i++) {
        const x = box.x0 + (i + 0.5) * CELL, z = box.z0 + (j + 0.5) * CELL;
        const t = len2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2)) : 0;
        if (Math.hypot(x - ax - dx * t, z - az - dz * t) < r) grid[j * w + i] = 1;
      }
  };
  for (const [ax, az, bx, bz] of lines) block(ax, az, bx, bz, WALKER + FENCE);
  for (const p of solids) for (let i = 0, k = p.length - 2; i < p.length; k = i, i += 2) block(p[k], p[k + 1], p[i], p[i + 1], WALKER);
  const todo = [0];
  grid[0] = 2;
  while (todo.length) {
    const c = todo.pop()!, i = c % w;
    for (const n of [i > 0 ? c - 1 : -1, i < w - 1 ? c + 1 : -1, c - w, c + w])
      if (n >= 0 && n < grid.length && !grid[n]) (grid[n] = 2), todo.push(n);
  }
  return (x: number, z: number) => grid[row(z) * w + col(x)];
}

test("every garden can be walked out of", () => {
  const rows = leicestershire.gardens!;
  const xs = rows.map((r) => r.x), zs = rows.map((r) => r.z);
  const box = { x0: Math.min(...xs) - 60, z0: Math.min(...zs) - 60, x1: Math.max(...xs) + 60, z1: Math.max(...zs) + 60 };
  const solids = leicestershire.infill!.map((b) => b.points);
  // (the mapped houses too, where the region's world has been built)
  const file = "public/regions/leicestershire/buildings.json";
  if (existsSync(file))
    for (const b of JSON.parse(readFileSync(file, "utf8")).buildings as { points: number[] }[])
      if (b.points[0] > box.x0 && b.points[0] < box.x1 && b.points[1] > box.z0 && b.points[1] < box.z1) solids.push(b.points);
  const at = walked(rows.flatMap((r) => gardenPlots(r).fences), solids, box);
  const shut = rows.filter((r) => {
    const plot = gardenPlots(r);
    let open = false;
    for (let s = 0.4; s < r.width - 0.3; s += 0.2) for (let t = 0.4; t < r.depth - 0.3; t += 0.2) {
      const [x, z] = plot.at(s, t);
      const v = at(x, z);
      if (v === 2) return false;
      if (v === 0) open = true;
    }
    return open; // (all of it under a house: no garden to be shut in)
  });
  expect(shut.map((r) => [r.x, r.z, r.front ?? false])).toEqual([]);
}, 60_000);
