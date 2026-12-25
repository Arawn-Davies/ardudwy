import { expect, test } from "vitest";
import type { Region } from "../region/api";
import type { WorldManifest } from "./manifest";
import { openMap } from "./openMap";

const manifest = (e: number, n: number, tiles: [number, number][]): WorldManifest => ({
  version: 1, origin: { e, n }, tileSize: 256, samples: 257, height: { scale: 0.02, offset: -100 },
  tiles: tiles.map(([tx, tz]) => ({ tx, tz, file: `tiles/${tx}_${tz}` })),
  backdrop: { file: "backdrop", samples: 5, spacing: 100 }, attribution: [`from ${e}`], structures: [],
  coarse: { file: "coarse.bin", samples: 65, stride: 4 }, far: { file: "far.bin", samples: 17 },
  sectors: { size: 4096, layers: ["coarse"], list: [[0, 0]] },
});
const pack = (id: string, joins?: Region["joins"]) => ({ id, worldPath: `regions/${id}/`, joins }) as Region;
const base = pack("base", [{ region: "east", x: 8192, z: 4096 }, { region: "gone", x: 0, z: 0 }]);
const packs = { base, east: pack("east"), gone: pack("gone") };
const maps: Record<string, WorldManifest> = {
  "regions/base/": manifest(1000, 9000, [[0, 0], [1, 0]]), "regions/east/": manifest(50000, 7000, [[0, 0]]),
};
const files: Record<string, unknown> = {
  "regions/base/places.json": { places: [{ name: "Here", kind: "town", x: 5, z: 5 }], streets: [], areas: [] },
  "regions/east/places.json": { places: [{ name: "There", kind: "town", x: 5, z: 5 }], streets: [], areas: [] },
  "regions/base/railway.json": { line: [0, 0, 9, 9] },
  "regions/east/railway.json": { line: [0, 0, 9, 9], stations: [{ name: "Halt", x: 1, z: 2 }], bridges: [[1, 1, 2, 2]], platforms: [[3, 3, 4, 4]], branches: [[5, 5, 6, 6]] },
};
const open = async (region = base) => {
  const warned: string[] = [];
  const map = await openMap(region, packs, {
    manifest: async (path) => maps[path] ?? Promise.reject(new Error("HTTP 404")),
    fetchBuf: async (url) => (url in files ? (new TextEncoder().encode(JSON.stringify(files[url])).buffer as ArrayBuffer) : Promise.reject(new Error(`HTTP 404`))),
    warn: (m) => warned.push(m),
  });
  return { map, warned };
};

test("a map opens with the regions joined on to it that are here; one that isn't is left off, and said", async () => {
  const { map, warned } = await open();
  expect(map.worlds.map((w) => w.region)).toEqual(["base", "east"]);
  expect(map.manifest.tiles.map((t) => [t.tx, t.tz])).toEqual([[0, 0], [1, 0], [32, 16]]);
  expect(warned.join()).toMatch(/gone.*404/);
  expect(map.ground.at(8200, 4100)).toBe(1);
});

test("the first region's own world must be there", async () => {
  await expect(open(pack("nowhere"))).rejects.toThrow(/404/);
});

test("a region by itself is its own world, as it was", async () => {
  const { map } = await open(pack("east"));
  expect(map.manifest).toBe(maps["regions/east/"]);
  expect(map.ground.has(0, 0)).toBe(true);
});

test("National Grid positions, each region's by its own", async () => {
  const { map } = await open();
  expect(map.origin(5, 5)).toEqual({ e: 1000, n: 9000 });
  // (8,192 m east, 4,096 m south of where its own metres begin)
  expect(map.origin(8200, 4100)).toEqual({ e: 50000 - 8192, n: 7000 + 4096 });
  expect(map.origin(-99999, 0)).toEqual({ e: 1000, n: 9000 });
  // the address's ?e=&n=: whichever region has ground there
  const start = { x: 1, z: 2, y: 3, yaw: 0, pitch: 0 };
  expect(map.startView("", start)).toEqual(start);
  expect(map.startView("?e=1300&n=8990", start)).toMatchObject({ x: 300, z: 10 });
  expect(map.startView("?e=50010&n=6980", start)).toMatchObject({ x: 8202, z: 4116 });
  expect(map.startView("?e=99&n=99", start)).toMatchObject({ x: 99 - 1000 });
});

test("the places of them all, and each joined region's railway where it stands", async () => {
  const { map } = await open();
  const places = (await map.places()) as { places: { name: string; x: number; z: number }[] };
  expect(places.places).toMatchObject([{ name: "Here", x: 5, z: 5 }, { name: "There", x: 8197, z: 4101 }]);
  expect(await map.railway(0)).toEqual(files["regions/base/railway.json"]);
  expect(await map.railway(1)).toMatchObject({
    line: [8192, 4096, 8201, 4105], stations: [{ name: "Halt", x: 8193, z: 4098 }], bridges: [[8193, 4097, 8194, 4098]],
    platforms: [[8195, 4099, 8196, 4100]], branches: [[8197, 4101, 8198, 4102]],
  });
});

test("the picture of each region's map, and the box it's of", async () => {
  const { map } = await open();
  expect(map.pictures()).toEqual([
    { url: "regions/base/map.png", extent: { x0: 0, z0: 0, x1: 512, z1: 256 } },
    { url: "regions/east/map.png", extent: { x0: 8192, z0: 4096, x1: 8448, z1: 4352 } },
  ]);
});
