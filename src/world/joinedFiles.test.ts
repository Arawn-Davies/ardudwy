import { expect, test } from "vitest";
import { joinManifests, joinedFiles, tileWorlds, type JoinedWorld } from "./joinedFiles";
import type { WorldManifest } from "./manifest";

const manifest = (tiles: [number, number][], list: [number, number][], more: Partial<WorldManifest> = {}): WorldManifest => ({
  version: 1, origin: { e: 0, n: 0 }, tileSize: 256, samples: 257, height: { scale: 0.02, offset: -100 },
  tiles: tiles.map(([tx, tz]) => ({ tx, tz, file: `tiles/${tx}_${tz}/height.bin`, cover: `tiles/${tx}_${tz}/cover.bin` })),
  backdrop: { file: "backdrop/height.bin", samples: 5, spacing: 100 },
  attribution: ["OS", "OSM"],
  cover: { classes: ["grass"], samples: 129, step: 2 },
  coarse: { file: "coarse.bin", samples: 65, stride: 4 },
  far: { file: "far.bin", samples: 17, cover: { file: "far_cover.bin", samples: 17 } },
  vegetation: { trees: { file: "vegetation/trees.bin", count: 3 }, bushes: { file: "vegetation/bushes.bin", count: 1 } },
  sectors: { size: 4096, layers: ["roads", "buildings", "trees", "coarse"], list },
  structures: [{ name: "Castle", file: "structures/castle.bin", cols: 2, rows: 2, cell: 1, x: 10, z: 20 }],
  ...more,
});
// the first; one on the same metres with ground in one of its squares too; one moved two squares east, one south
const worlds = (): JoinedWorld[] => [
  { region: "west", dir: "w/", at: { x: 0, z: 0 }, manifest: manifest([[0, 0], [1, 0]], [[0, 0]]) },
  { region: "march", dir: "m/", at: { x: 0, z: 0 }, backdrop: false, manifest: manifest([[2, 0]], [[0, 0], [1, 0]]) },
  { region: "east", dir: "e/", at: { x: 8192, z: 4096 }, manifest: manifest([[-1, 3]], [[-1, 0]], { attribution: ["OSM", "EA"] }) },
];

test("one manifest of them all: each one's tiles and squares where it stands, its files its own", () => {
  const m = joinManifests(worlds());
  expect(m.tiles.map((t) => [t.tx, t.tz])).toEqual([[0, 0], [1, 0], [2, 0], [31, 19]]);
  expect(m.tiles.map((t) => t.file)).toEqual(["tiles/0_0/height.bin", "tiles/1_0/height.bin", "@1/tiles/2_0/height.bin", "@2/tiles/-1_3/height.bin"]);
  expect(m.tiles[3].cover).toBe("@2/tiles/-1_3/cover.bin");
  // (a square two worlds have ground in: each part held by itself)
  expect(m.sectors?.list).toEqual([[0, 0], [0, 0, 1], [1, 0], [1, 1]]);
  expect(m.attribution).toEqual(["OS", "OSM", "EA"]);
  // (a like name isn't the first's own castle, whose plan the region has)
  expect(m.structures.map((s) => [s.name, s.file, s.x, s.z])).toEqual([
    ["Castle", "structures/castle.bin", 10, 20], ["march: Castle", "@1/structures/castle.bin", 10, 20], ["east: Castle", "@2/structures/castle.bin", 8202, 4116],
  ]);
  expect(m.backdrops).toEqual([{ file: "@2/backdrop/height.bin", samples: 5, spacing: 100, x: 8192, z: 4096, part: 2 }]);
});

test("their distant ground stays a file each, with the box it lies in: one far off needn't be read yet", () => {
  expect(joinManifests(worlds()).far?.parts).toEqual([
    { file: "far.bin", cover: "far_cover.bin", from: 0, count: 2, x0: 0, z0: 0, x1: 512, z1: 256 },
    { file: "@1/far.bin", cover: "@1/far_cover.bin", from: 2, count: 1, x0: 512, z0: 0, x1: 768, z1: 256 },
    { file: "@2/far.bin", cover: "@2/far_cover.bin", from: 3, count: 1, x0: 7936, z0: 4864, x1: 8192, z1: 5120 },
  ]);
});

test("a world made another way can't be joined, and neither can one not moved by whole squares", () => {
  const [a, b, c] = worlds();
  expect(() => joinManifests([a, { ...b, manifest: { ...b.manifest, samples: 129 } }])).toThrow(/march/);
  expect(() => joinManifests([a, { ...b, manifest: { ...b.manifest, far: undefined } }])).toThrow(/march/);
  expect(() => joinManifests([a, { ...c, at: { x: 100, z: 0 } }])).toThrow(/whole/);
});

const json = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).buffer as ArrayBuffer;
const served = (files: Record<string, ArrayBuffer>, asked: string[] = []) => async (url: string) => {
  asked.push(url);
  if (!files[url]) throw new Error(`HTTP 404 ${url}`);
  return files[url];
};

test("each file is asked for from its own world, by the name it has there", async () => {
  const asked: string[] = [];
  const raw = new Uint8Array([1, 2]).buffer;
  const all = ["w/tiles/0_0/height.bin", "e/tiles/-1_3/height.bin", "w/sectors/0_0/coarse.bin", "m/sectors/0_0/coarse.bin", "e/sectors/-1_0/coarse.bin"];
  const files = joinedFiles(worlds(), served(Object.fromEntries(all.map((f) => [f, raw])), asked));
  for (const f of ["tiles/0_0/height.bin", "@2/tiles/-1_3/height.bin", "sectors/0_0/coarse.bin", "sectors/0_0_1/coarse.bin", "sectors/1_1/coarse.bin"]) await files.buf(f);
  expect(asked).toEqual(all);
});

test("a square's things are moved to where its world stands, and numbered apart from the others'", async () => {
  const files = joinedFiles(worlds(), served({
    "w/sectors/0_0/buildings.json": json({ buildings: [{ id: 5, n: 0, base: 1, top: 9, points: [1, 2], door: [1, 1] }] }),
    "e/sectors/-1_0/buildings.json": json({ buildings: [{ id: 6, n: 0, base: 1, top: 9, points: [1, 2], door: [3, 4] }] }),
    "e/sectors/-1_0/roads.json": json({ roads: [{ id: "a", n: 7, points: [0, 0, 5, 5] }] }),
    "e/sectors/-1_0/tiles.json": json({ tiles: [[-1, 3]] }),
  }));
  expect(await files.json("sectors/0_0/buildings.json")).toEqual({ buildings: [{ id: 5, n: 0, base: 1, top: 9, points: [1, 2], door: [1, 1] }] });
  const [b] = ((await files.json("sectors/1_1/buildings.json")) as { buildings: { n: number }[] }).buildings;
  expect(b).toMatchObject({ id: 6, points: [8193, 4098], door: [8195, 4100], region: "east" });
  const [r] = ((await files.json("sectors/1_1/roads.json")) as { roads: { n: number }[] }).roads;
  expect(r).toMatchObject({ id: "a", points: [8192, 4096, 8197, 4101] });
  expect(b.n).toBeGreaterThan(1e8);
  expect(r.n - b.n).toBe(7);
  expect(await files.json("sectors/1_1/tiles.json")).toEqual({ tiles: [[31, 19]] });
});

test("its trees too: moved, and numbered apart", async () => {
  const files = joinedFiles(worlds(), served({
    "e/sectors/-1_0/trees.bin": new Float32Array([1, 2, 8, 3, 4, 9]).buffer,
    "e/sectors/-1_0/trees.idx": new Uint32Array([4, 6]).buffer,
    "m/sectors/1_0/trees.idx": new Uint32Array([4, 6]).buffer,
  }));
  expect([...new Float32Array(await files.buf("sectors/1_1/trees.bin"))]).toEqual([8193, 4098, 8, 8195, 4100, 9]);
  const east = [...new Uint32Array(await files.buf("sectors/1_1/trees.idx"))], march = [...new Uint32Array(await files.buf("sectors/1_0/trees.idx"))];
  expect(east[1] - east[0]).toBe(2);
  expect(new Set([4, 6, ...east, ...march]).size).toBe(6);
});

test("the whole map's airfields are every world's; one without any adds none", async () => {
  const field = (x: number) => ({ runways: [{ points: [x, 0, x, 9], width: 30 }], taxiways: [], aprons: [], hangars: [] });
  const files = joinedFiles(worlds(), served({ "w/airfield.json": json(field(1)), "e/airfield.json": json(field(2)) }));
  expect(((await files.json("airfield.json")) as { runways: { points: number[] }[] }).runways.map((r) => r.points)).toEqual([[1, 0, 1, 9], [8194, 4096, 8194, 4105]]);
});

test("whose ground a place is", () => {
  const w = tileWorlds(joinManifests(worlds()), worlds());
  expect(w.at(10, 10)).toBe(0);
  expect(w.at(600, 10)).toBe(1);
  expect(w.at(8000, 5000)).toBe(2);
  expect(w.at(600, 600)).toBe(-1); // (no ground there)
  expect(w.at(-9999, 99999)).toBe(-1);
  expect(w.has(31, 19)).toBe(true);
  expect(w.has(31, 18)).toBe(false);
});
