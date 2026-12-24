import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { worldSolidParts } from "../../../src/world/worldSolids";
import { writeSectors, writeSolids } from "./joinSectors";
import { encodeSolids } from "./solidsFile";

const square = (x: number, z: number, h = 4) => [x - h, z - h, x + h, z - h, x + h, z + h, x - h, z + h];
const road = (points: number[], kind = "residential") => ({ kind, points, width: 5, name: "", id: 1 });
const world = {
  solid: [square(20, 20), square(120, 20), square(40, 60)],
  solidTops: [8, 9, 10],
  solidBottoms: [-Infinity, 3, -Infinity],
  roads: [road([10, 40, 110, 40])],
  barriers: [
    { kind: "fence", points: [5, 90, 30, 90] },
    { kind: "wall", points: [70, 100, 95, 100] },
  ],
  trees: new Float32Array([12, 80, 1, 100, 90, 1, 30, 110, 1, 66, 70, 1]),
  buildings: [
    { id: 1, kind: "house", base: 0, top: 8, points: square(20, 20) },
    { id: 2, kind: "house", base: 0, top: 9, points: square(120, 20) },
  ],
  decks: () => ({}),
} as never as Parameters<typeof writeSectors>[0]["world"];
const tiles = [{ tx: 0, tz: 0 }, { tx: 1, tz: 0 }];
const floor = new Uint16Array([1, 2, 3, 4, 5, 6, 7, 8]);

test("each sector has its own solids, in the order the whole map's are, the trees among them", () => {
  const out = mkdtempSync(join(tmpdir(), "sectors-")) + "/";
  writeSectors({ out, size: 64, list: [[0, 0], [1, 0], [0, 1], [1, 1]], tiles, tileSize: 64, world, publicRoads: [], floor, per: 2 });
  const parts = worldSolidParts(world, 64);
  const all = [...parts.buildings, ...parts.fences, ...parts.rest];
  const sector = (f: number[]) => {
    const n = f.length / 2, mean = (from: number) => f.reduce((s, v, i) => (i % 2 === from ? s + v : s), 0) / n;
    return `${Math.floor(mean(0) / 64)}_${Math.floor(mean(1) / 64)}`;
  };
  let seen = 0;
  for (const key of readdirSync(out + "sectors")) {
    const mine = all.flatMap((f, k) => (sector(f) === key ? [k] : []));
    const built = mine.filter((k) => k < parts.buildings.length), fenced = mine.filter((k) => k >= parts.buildings.length && k < parts.buildings.length + parts.fences.length);
    const want = encodeSolids(mine.map((k) => all[k]), built.length, fenced.length, built.map((k) => world.solidTops[k]), built.map((k) => world.solidBottoms[k]));
    expect(new Uint8Array(readFileSync(`${out}sectors/${key}/solids.bin`)), key).toEqual(new Uint8Array(want));
    seen += mine.length;
  }
  expect(seen).toBe(all.length);
  expect([...new Uint16Array(new Uint8Array(readFileSync(`${out}sectors/1_0/floor.bin`)).buffer)]).toEqual([5, 6, 7, 8]);
  expect(JSON.parse(readFileSync(out + "sectors.json", "utf8")).size).toBe(64);
});

test("a world without sectors has all its solids in one file", () => {
  const out = mkdtempSync(join(tmpdir(), "solids-")) + "/";
  writeSolids(out, world, 64);
  const parts = worldSolidParts(world, 64);
  const want = encodeSolids([...parts.buildings, ...parts.fences, ...parts.rest], 3, parts.fences.length, world.solidTops, world.solidBottoms);
  expect(new Uint8Array(readFileSync(out + "solids.bin"))).toEqual(new Uint8Array(want));
});
