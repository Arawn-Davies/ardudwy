/**
 * The whole map's own part of the native bake, once its blocks are done: what's solid, the decks, the public roads,
 * the buildings and the floor, a sector at a time. Apart from bake.ts so that a change here bakes no block again
 * (bake.config.ts lists what only this reaches).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { walkWalls } from "../../../src/npc/pedestrians";
import { decksToJson } from "../../../src/world/bridges";
import { SOLID_CHUNK, buildObstacleIndex, insideAny } from "../../../src/world/obstacles";
import type { Road } from "../../../src/world/roads";
import type { World } from "../../../src/world/world";
import { solidLines, trunk } from "../../../src/world/worldSolids";
import { encodeSolids } from "./solidsFile";

type Joined = Pick<World, "solid" | "solidTops" | "solidBottoms" | "roads" | "barriers" | "trees" | "buildings" | "decks">;

/** A building as the ports' rooms and doors need it: measured from the same heights as the walls they're drawn inside. */
export const plainBuilding = (b: World["buildings"][number]) => ({ id: b.id, kind: b.kind, name: b.name, base: b.base, top: b.top, floor: b.floor, ridge: b.ridge, points: b.points, door: b.door });

/** Everything solid in one file, for a world without sectors (one with them is only ever read a sector at a time). */
export function writeSolids(out: string, world: Joined, tileSize: number) {
  const { fences, walls, lights } = solidLines(world, tileSize);
  const trees = Array.from({ length: world.trees.length / 3 }, (_, k) => trunk(world.trees, k));
  const buf = encodeSolids([...world.solid, ...fences, ...walls, ...trees, ...lights], world.solid.length, fences.length, world.solidTops, world.solidBottoms);
  writeFileSync(out + "solids.bin", new Uint8Array(buf));
  console.log(`solids: ${world.solid.length + fences.length + walls.length + trees.length + lights.length} footprints, ${(buf.byteLength / 1048576).toFixed(1)} MB`);
}

/**
 * By sector of the map (the world's sectors: pipeline sectors.py), for the ports to hold only the sectors near you:
 * sectors/<sx>_<sz>/ the solids (by each one's middle: the buildings and the castle, the fences, the rest), the decks
 * (by each segment's middle), the public roads (each whole in every sector it touches), the buildings (by their
 * middle), and the 2 m floor of the sector's tiles; sectors.json lists them.
 */
export function writeSectors(on: {
  out: string;
  size: number;
  list: readonly (readonly number[])[];
  tiles: readonly { tx: number; tz: number }[];
  tileSize: number;
  world: Joined;
  publicRoads: Road[];
  floor: Uint16Array;
  per: number;
}) {
  const { out, size, tiles, tileSize, world, floor, per } = on;
  const keyOf = (x: number, z: number) => `${Math.floor(x / size)}_${Math.floor(z / size)}`;
  const middle = (f: ArrayLike<number>) => {
    let x = 0, z = 0;
    const n = f.length / 2;
    for (let i = 0; i < n; i++) (x += f[i * 2]), (z += f[i * 2 + 1]);
    return keyOf(x / n, z / n);
  };
  // (the solids as indices, the trees' into the world's own list of them: a county has tens of millions, and an array
  // each ran the heap out)
  const empty = () => ({ blocks: [] as number[], fences: [] as number[], walls: [] as number[], trees: [] as number[], lights: [] as number[], decks: {} as Record<string, number[]>, roads: [] as unknown[], buildings: [] as unknown[], tiles: [] as number[] });
  const bins = new Map<string, ReturnType<typeof empty>>();
  const bin = (k: string) => {
    let b = bins.get(k);
    if (!b) bins.set(k, (b = empty()));
    return b;
  };
  for (const [sx, sz] of on.list) bin(`${sx}_${sz}`);
  const { fences, walls, lights } = solidLines(world, tileSize);
  world.solid.forEach((f, k) => bin(middle(f)).blocks.push(k));
  fences.forEach((f, k) => bin(middle(f)).fences.push(k));
  walls.forEach((f, k) => bin(middle(f)).walls.push(k));
  const trees = world.trees.length / 3;
  for (let k = 0; k < trees; k++) bin(middle(trunk(world.trees, k))).trees.push(k);
  lights.forEach((f, k) => bin(middle(f)).lights.push(k));
  for (const [kind, v] of Object.entries(decksToJson(world.decks())))
    for (let i = 0; i + 6 < v.length; i += 7) {
      const b = bin(keyOf((v[i] + v[i + 2]) / 2, (v[i + 1] + v[i + 3]) / 2));
      (b.decks[kind] ??= []).push(...v.slice(i, i + 7));
    }
  // (each road's walls worked out now, against the buildings and the castle down to the ground, as the game's walk
  // network has them: the ports' network then asks nothing as sectors come)
  const grounded = buildObstacleIndex(world.solid.filter((_, k) => world.solidBottoms[k] === -Infinity), SOLID_CHUNK);
  for (const road of on.publicRoads) {
    const r = { ...road, walls: walkWalls(road, (x, z) => insideAny(x, z, grounded)) };
    const keys = new Set<string>();
    const p = r.points;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const n = Math.max(1, Math.ceil(Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) / 16));
      for (let k = 0; k <= n; k++) keys.add(keyOf(p[i] + ((p[i + 2] - p[i]) * k) / n, p[i + 1] + ((p[i + 3] - p[i + 1]) * k) / n));
    }
    for (const k of keys) bin(k).roads.push(r);
  }
  for (const b of world.buildings) bin(middle(b.points)).buildings.push(plainBuilding(b));
  tiles.forEach((t, k) => bin(keyOf((t.tx + 0.5) * tileSize, (t.tz + 0.5) * tileSize)).tiles.push(k));
  let solids = 0;
  for (const [key, b] of bins) {
    const dir = `${out}sectors/${key}/`;
    mkdirSync(dir, { recursive: true });
    const own = [...b.blocks.map((k) => world.solid[k]), ...b.fences.map((k) => fences[k]), ...b.walls.map((k) => walls[k]), ...b.trees.map((k) => trunk(world.trees, k)), ...b.lights.map((k) => lights[k])];
    solids += own.length;
    writeFileSync(dir + "solids.bin", new Uint8Array(encodeSolids(own, b.blocks.length, b.fences.length, b.blocks.map((k) => world.solidTops[k] ?? 0), b.blocks.map((k) => world.solidBottoms[k] ?? -Infinity))));
    writeFileSync(dir + "decks.json", JSON.stringify(b.decks));
    writeFileSync(dir + "roads-public.json", JSON.stringify(b.roads));
    writeFileSync(dir + "buildings.json", JSON.stringify({ buildings: b.buildings }));
    const ground = new Uint16Array(b.tiles.length * per * per);
    b.tiles.forEach((k, i) => ground.set(floor.subarray(k * per * per, (k + 1) * per * per), i * per * per));
    writeFileSync(dir + "floor.bin", new Uint8Array(ground.buffer));
    writeFileSync(dir + "sector.json", JSON.stringify({ tiles: b.tiles.map((k) => [tiles[k].tx, tiles[k].tz]) }));
  }
  writeFileSync(out + "sectors.json", JSON.stringify({ size, list: [...bins.keys()].map((k) => k.split("_").map(Number)) }));
  console.log(`sectors: ${bins.size}, ${solids} solids`);
}
