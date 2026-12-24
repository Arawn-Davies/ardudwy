/**
 * The native bake in blocks: squares of the map, 16 km a side, each baked by a process of its own as a small world of
 * its own (its tiles, and those a sector either side so whatever reaches into it is there), several side by side. What
 * a block's made from is only what it holds, so ports/bake.py keeps each and bakes again only those a change reaches.
 * A last process (the join) loads the whole world for what's the whole map's (its picture, the solids, the sectors)
 * and joins the blocks' packs on (bakeShards.ts mergeShard). ports/bake.py has the same squares: keep the two alike.
 */
import type { WorldManifest } from "../../../src/world/manifest";

/** Tiles a block's side, and the tiles held either side of it (a sector each way). */
export const BLOCK = 64;
export const MARGIN = 16;

type At = { tx: number; tz: number };
const blockKey = (t: At) => `${Math.floor(t.tx / BLOCK)}_${Math.floor(t.tz / BLOCK)}`;

/** The blocks with a tile on them, north to south and west to east. */
export function blocksOf(tiles: At[]): string[] {
  const at = (k: string) => k.split("_").map(Number);
  return [...new Set(tiles.map(blockKey))].sort((a, b) => at(a)[1] - at(b)[1] || at(a)[0] - at(b)[0]);
}

/** Which block bakes what stands at a tile: its own, or for a place just off the map (a road's end) the one beside it. */
export function blockAt(blocks: string[]): (tx: number, tz: number) => string | undefined {
  const known = new Set(blocks);
  return (tx, tz) => {
    const own = blockKey({ tx, tz });
    if (known.has(own)) return own;
    const [bx, bz] = own.split("_").map(Number);
    let best: string | undefined, least = Infinity;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const k = `${bx + i}_${bz + j}`;
        if (!known.has(k)) continue;
        const d = Math.hypot((bx + i + 0.5) * BLOCK - tx - 0.5, (bz + j + 0.5) * BLOCK - tz - 0.5);
        if (d < least) (best = k), (least = d);
      }
    return best;
  };
}

/** The world cut down to what a block holds, and each tile kept's place in the whole list (the whole map's ground
 * files are a record a tile, in that order: sliced by it). */
export function cutToBlock(manifest: WorldManifest, block: string): { manifest: WorldManifest; places: number[] } {
  const [bx, bz] = block.split("_").map(Number);
  const x0 = bx * BLOCK - MARGIN, x1 = (bx + 1) * BLOCK + MARGIN, z0 = bz * BLOCK - MARGIN, z1 = (bz + 1) * BLOCK + MARGIN;
  const places: number[] = [];
  manifest.tiles.forEach((t, k) => {
    if (t.tx >= x0 && t.tx < x1 && t.tz >= z0 && t.tz < z1) places.push(k);
  });
  const s = manifest.sectors;
  const n = s ? s.size / manifest.tileSize : 1;
  return {
    manifest: {
      ...manifest,
      tiles: places.map((k) => manifest.tiles[k]),
      ...(s ? { sectors: { ...s, list: s.list.filter(([sx, sz]) => sx * n < x1 && (sx + 1) * n > x0 && sz * n < z1 && (sz + 1) * n > z0) } } : {}),
    },
    places,
  };
}

/** `places` as runs of neighbours: [first, how many], for reading a file's records a stretch at a time. */
export function runs(places: number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const k of places) {
    const last = out[out.length - 1];
    if (last && last[0] + last[1] === k) last[1]++;
    else out.push([k, 1]);
  }
  return out;
}
