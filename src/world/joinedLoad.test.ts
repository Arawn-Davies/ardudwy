import { expect, test, vi } from "vitest";
import type * as THREE from "three";
import type { WorldManifest } from "./manifest";
import type { WorldFiles } from "./joinedFiles";
import { streamChunks } from "./chunks";
import { loadWorld } from "./world";

// Two worlds as one map (joinedFiles.ts), tiles of 4 m in squares of 64 m. The first: tiles 0 and 1, in square 0_0. The
// second: tile 2 in the same square (its part of it 0_0_1), and tile 1000 in 62_0_1... 4 km on. The first's ground at
// 16 m is 40 m high, the second's 30; at 4 m 60 and 70; detailed 100.
const level = (m: number) => Math.round((m + 100) / 0.02);
const heights = (tiles: number, m: number) => new Uint16Array(tiles * 4).fill(level(m)).buffer as ArrayBuffer;
const manifest: WorldManifest = {
  version: 1, origin: { e: 0, n: 0 }, tileSize: 4, samples: 5, height: { scale: 0.02, offset: -100 },
  tiles: [
    { tx: 0, tz: 0, file: "tiles/0_0" }, { tx: 1, tz: 0, file: "tiles/1_0" },
    { tx: 2, tz: 0, file: "@1/tiles/2_0" }, { tx: 1000, tz: 0, file: "@1/tiles/1000_0" },
  ],
  backdrop: { file: "backdrop", samples: 5, spacing: 50 }, // (100 m each way)
  backdrops: [{ file: "@1/backdrop", samples: 5, spacing: 50, x: 4000, z: 0, part: 1 }],
  attribution: [], structures: [],
  coarse: { file: "coarse.bin", samples: 2, stride: 4 },
  far: {
    file: "far.bin", samples: 2,
    parts: [
      { file: "far.bin", from: 0, count: 2, x0: 0, z0: 0, x1: 8, z1: 4 },
      { file: "@1/far.bin", from: 2, count: 2, x0: 3000, z0: 0, x1: 4004, z1: 4 },
    ],
  },
  roads: { file: "roads.json" },
  sectors: { size: 64, layers: ["coarse", "roads"], list: [[0, 0], [0, 0, 1], [62, 0]] },
};
const road = (id: string, n: number, x: number) => ({ id, kind: "residential", width: 4, points: [x, 1, x + 3, 1], n });
const served = (asked: string[], more: Record<string, ArrayBuffer | unknown> = {}): WorldFiles => {
  const all: Record<string, ArrayBuffer | unknown> = {
    "far.bin": heights(2, 40), "@1/far.bin": heights(2, 30),
    backdrop: new Uint16Array(25).fill(level(0)).buffer, "@1/backdrop": new Uint16Array(25).fill(level(20)).buffer,
    "sectors/0_0/tiles.json": { tiles: [[0, 0], [1, 0]] }, "sectors/0_0/coarse.bin": heights(2, 60),
    "sectors/0_0_1/tiles.json": { tiles: [[2, 0]] }, "sectors/0_0_1/coarse.bin": heights(1, 70),
    "sectors/62_0/tiles.json": { tiles: [[1000, 0]] }, "sectors/62_0/coarse.bin": heights(1, 70),
    "sectors/0_0/roads.json": { roads: [road("1:0", 0, 1)] }, "sectors/0_0_1/roads.json": { roads: [road("1:0", 1e9, 8)] },
    "sectors/62_0/roads.json": { roads: [road("2:0", 1e9 + 1, 4000)] },
    ...more,
  };
  const get = (f: string) => {
    asked.push(f);
    if (f in all) return all[f];
    if (/tiles\/-?\d+_/.test(f)) return new Uint16Array(25).fill(level(100)).buffer;
    throw new Error(`HTTP 404 ${f}`);
  };
  return { buf: async (f) => get(f) as ArrayBuffer, json: async (f) => get(f) };
};
const nowhere = async () => { throw new Error("read by its address"); };
const settle = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const load = (asked: string[], m = manifest, more = {}, opts = {}) =>
  loadWorld(m, "world/", nowhere, { x: 1, z: 1 }, { sectorRadius: 0, farRange: 1000, files: served(asked, more), ...opts });

test("a joined world's distant ground is read as you near it, not at the start, and drawn when it comes", async () => {
  const asked: string[] = [];
  const world = await load(asked);
  expect(world.failed).toEqual([]);
  expect(asked).toContain("far.bin");
  expect(asked).not.toContain("@1/far.bin");
  world.update(3500, 1);
  await settle();
  world.update(3500, 1);
  expect(asked.filter((f) => f === "@1/far.bin")).toHaveLength(1);
  expect(world.groundHeight(4001, 1)).toBeCloseTo(30, 1);
  expect(world.group.getObjectByName("tile:1000_0:far")).toBeDefined();
});

test("squares already drawn round you gain a world's ground when it comes late", async () => {
  const asked: string[] = [];
  // (the second's within reach from the start: asked for at once, but not waited for)
  const m = { ...manifest, far: { ...manifest.far!, parts: manifest.far!.parts!.map((p, k) => (k ? { ...p, x0: 8 } : p)) } };
  const world = await load(asked, m);
  expect(world.group.getObjectByName("tile:0_0:far")).toBeDefined();
  await settle();
  world.update(1, 1);
  expect(world.group.getObjectByName("tile:2_0:far")).toBeDefined();
});

test("distant ground that wouldn't load is said once, and tried again later", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const asked: string[] = [];
    let broken = true;
    const files = served(asked);
    const world = await load(asked, manifest, {}, { files: { ...files, buf: async (f: string) => { if (f === "@1/far.bin" && broken) { asked.push(f); throw new Error("HTTP 503"); } return files.buf(f); } } });
    for (const x of [3500, 3600, 3700]) (world.update(x, 1), await settle());
    expect(world.failed.filter((f) => f.key === "far")).toHaveLength(1);
    expect(asked.filter((f) => f === "@1/far.bin")).toHaveLength(1);
    broken = false;
    vi.setSystemTime(Date.now() + 60_000);
    world.update(3500, 1);
    await settle();
    expect(world.groundHeight(4001, 1)).toBeCloseTo(30, 1);
  } finally {
    vi.useRealTimers();
  }
});

test("a square two worlds have ground in: both parts held, and both let go", async () => {
  const asked: string[] = [];
  const world = await load(asked);
  expect(asked).toContain("sectors/0_0_1/coarse.bin");
  expect(world.roads.map((r) => r.points[0])).toEqual([1, 8]); // (a like name in each: two roads)
  const until = async (done: () => boolean) => { for (let i = 0; i < 200 && !done(); i++) (world.update(4001, 1), await settle(1)); };
  await until(() => world.roads.length === 1);
  expect(world.roads.map((r) => r.id)).toEqual(["2:0"]);
  expect(world.failed).toEqual([]);
});

test("each world's own backdrop past the first's, and the first's sunk under a joined world's tiles", async () => {
  const asked: string[] = [];
  const m = { ...manifest, far: { ...manifest.far!, parts: manifest.far!.parts!.map((p, k) => (k ? { ...p, x0: 8 } : p)) } };
  const high = new Uint16Array(25).fill(level(50)).buffer; // (over the second's 30 m ground)
  const world = await load(asked, m, { backdrop: high });
  // (drawn in 4 x 4 pieces: the one south-east of the middle has tile 2 on it, the north-west corner's is clear of it)
  const drawn = (k: number) => (world.group.children.find((o) => o.name === "backdrop")!.children[k] as THREE.Mesh).geometry.uuid;
  const before = [drawn(10), drawn(0)];
  for (let i = 0; i < 40 && drawn(10) === before[0]; i++) (world.update(1, 1), await settle(1)); // (a piece of the work a frame)
  expect(drawn(10)).not.toBe(before[0]);
  expect(drawn(0)).toBe(before[1]);
  expect(world.groundHeight(4050, 60)).toBeCloseTo(20, 1);
  expect(world.groundHeight(20, 20)).toBeLessThan(26); // (beside tile 2: down to 5 m below its 30 m)
  expect(world.groundHeight(-90, -90)).toBeCloseTo(50, 1);
  expect(world.group.children.filter((o) => o.name === "backdrop")).toHaveLength(2);
});

test("a joined world's castle is built when you're there, on its own ground, and is solid from then", async () => {
  const asked: string[] = [];
  const castle = (name: string, file: string, x: number) => ({ name, file, cols: 1, rows: 1, cell: 1, x, z: 1 });
  const m = { ...manifest, structures: [castle("Castle", "castle", 1), castle("east: Castle", "@1/castle", 4001)] };
  const world = await load(asked, m, { castle: new Uint16Array([level(110)]).buffer, "@1/castle": new Uint16Array([level(120)]).buffer });
  expect(world.group.getObjectByName("structure:Castle")).toBeDefined();
  expect(asked).not.toContain("@1/castle");
  expect(world.solidTops).toHaveLength(1);
  const before = world.layersVersion();
  for (let i = 0; i < 200 && !world.group.getObjectByName("structure:east: Castle"); i++) (world.update(4001, 1), await settle(1));
  expect(world.group.getObjectByName("structure:east: Castle")).toBeDefined();
  expect(world.solidTops.map(Math.round)).toEqual([110, 120]);
  expect(world.layersVersion()).toBeGreaterThan(before);
  expect(asked.filter((f) => f === "@1/castle")).toHaveLength(1);
});

test("somewhere in a world not read yet: waited for, then stood on", async () => {
  const asked: string[] = [];
  const world = await load(asked);
  expect(world.holds(1, 1)).toBe(true);
  expect(world.holds(4001, 1)).toBe(false);
  expect(world.tileGround(1, 1)).toBeGreaterThan(50);
  expect(world.tileGround(4001, 1)).toBeUndefined(); // (its height isn't known: not taken for the backdrop's, or the sea)
  const read = world.groundRead();
  // (two askings, one reading)
  expect(await Promise.all([world.near(4001, 1), world.near(4001, 1)])).toEqual([true, true]);
  expect(asked.filter((f) => f === "@1/far.bin")).toHaveLength(1);
  expect(world.tileGround(4001, 1)).toBeCloseTo(30, 1);
  expect(world.groundRead()).toBeGreaterThan(read);
  expect(await world.near(4001, 1)).toBe(true);
});

test("ground that wouldn't load says so to whoever waits for it", async () => {
  const asked: string[] = [];
  const files = served(asked);
  const world = await load(asked, manifest, {}, { files: { ...files, buf: async (f: string) => { if (f === "@1/far.bin") throw new Error("HTTP 503"); return files.buf(f); } } });
  expect(await world.near(4001, 1)).toBe(false);
  expect(world.holds(4001, 1)).toBe(false);
});

test("the railway bridges of the worlds joined on are there only round you; the first's always are", async () => {
  const world = await load([]);
  world.addBridges([{ points: [2, 0, 2, 4], width: 3 }], "rail");
  world.addBridges([{ points: [10, 0, 10, 4], width: 3 }, { points: [30000, 0, 30000, 4], width: 3 }], "rail", true);
  const ends = () => new Set((world.decks().rail?.segments ?? []).map((s) => Math.round(s.ax)));
  expect([...ends()].sort((a, b) => a - b)).toEqual([2, 10]);
});

test("platforms added leave the paths by the others as they are", async () => {
  const world = await load([]);
  const paths = () => world.chunks.filter((c) => c.object && c.parent.name === "roads").length;
  const first = [0, 2, 4, 2];
  world.setPlatforms([first], [3]);
  streamChunks(world.chunks, 1, 1, 1, Infinity);
  const built = paths();
  expect(built).toBeGreaterThan(0);
  world.setPlatforms([first, [30000, 0, 30010, 0]], [3, 3]);
  expect(paths()).toBe(built);
});
