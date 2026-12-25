import { Matrix4, type BatchedMesh } from "three";
import { expect, test } from "vitest";
import type { WorldManifest } from "./manifest";
import { loadWorld } from "./world";

// A long world of 4 m tiles in 64 m sectors: tiles 0, 1 and 10 in sector 0_0, tile 16 in sector 1_0 (64 m on), tile
// 1000 in sector 62_0 (4 km on). Every tile's ground at 16 m (far.bin) is 40 m high; at 4 m (each sector's
// coarse.bin) 60 m; detailed 100 m: so which is used can be told.
const far: WorldManifest = {
  version: 1,
  origin: { e: 258100, n: 331250 },
  tileSize: 4,
  samples: 5,
  height: { scale: 0.02, offset: -100 },
  tiles: [
    { tx: 0, tz: 0, file: "tiles/0_0/height.bin" },
    { tx: 1, tz: 0, file: "tiles/1_0/height.bin" },
    { tx: 10, tz: 0, file: "tiles/10_0/height.bin" },
    { tx: 16, tz: 0, file: "tiles/16_0/height.bin" },
    { tx: 1000, tz: 0, file: "tiles/1000_0/height.bin" },
  ],
  backdrop: { file: "backdrop/height.bin", samples: 5, spacing: 50 },
  attribution: [],
  structures: [],
  coarse: { file: "coarse.bin", samples: 2, stride: 4 },
  far: { file: "far.bin", samples: 2 },
  sectors: { size: 64, layers: ["coarse"], list: [[0, 0], [1, 0], [62, 0]] },
};
const level = (m: number) => Math.round((m + 100) / 0.02);
const json = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).buffer as ArrayBuffer;
const ofSector: Record<string, [number, number][]> = { "0_0": [[0, 0], [1, 0], [10, 0]], "1_0": [[16, 0]], "62_0": [[1000, 0]] };
const farFetch = (asked: string[]) => async (url: string) => {
  asked.push(url);
  if (url.endsWith("far.bin")) return new Uint16Array(5 * 4).fill(level(40)).buffer;
  if (url.endsWith("world/coarse.bin")) return new Uint16Array(5 * 4).fill(level(60)).buffer;
  const s = /sectors\/(-?\d+_-?\d+)\/(tiles\.json|coarse\.bin)$/.exec(url);
  if (s) return s[2] === "tiles.json" ? json({ tiles: ofSector[s[1]] }) : new Uint16Array(ofSector[s[1]].length * 4).fill(level(60)).buffer;
  if (url.includes("backdrop")) return new Uint16Array(25).fill(5000).buffer;
  return new Uint16Array(25).fill(level(100)).buffer;
};
const settle = () => new Promise((r) => setTimeout(r, 0));

test("with only the sectors near you held, the ground beyond them is the far level's", async () => {
  const asked: string[] = [];
  const world = await loadWorld(far, "world/", farFetch(asked), { x: 0, z: 0 }, { sectorRadius: 0 });
  expect(world.failed).toEqual([]);
  // (the whole 4 m file isn't read: each held sector brings its own)
  expect(asked).not.toContain("world/coarse.bin");
  expect(asked).toContain("world/sectors/0_0/coarse.bin");
  expect(asked).not.toContain("world/sectors/62_0/coarse.bin");
  expect(world.groundHeight(1, 1)).toBeCloseTo(100, 1); // detailed, near
  expect(world.groundHeight(41, 1)).toBeCloseTo(60, 1); // the held sector's 4 m (tile 10, not yet detailed)
  expect(world.groundHeight(4001, 1)).toBeCloseTo(40, 1); // the far level
});

test.each([false, true])("batchCoarse=%s, a tile's far stand-in is hidden while its sector is held, and shown again when it's let go", async (batchCoarse) => {
  const world = await loadWorld(far, "world/", farFetch([]), { x: 0, z: 0 }, { sectorRadius: 0, batchCoarse });
  // Batched markers stay outside the scene. Inspect the actual draw instances.
  const tile = (tx: number, kind: "far" | "coarse") => {
    if (!batchCoarse) return world.group.getObjectByName(`tile:${tx}_0:${kind}`);
    const matrix = new Matrix4();
    for (const object of world.group.children) {
      if (object.name !== `tile:${kind}`) continue;
      const batch = object as BatchedMesh;
      for (let i = 0; i < batch.instanceCount; i++) {
        batch.getMatrixAt(i, matrix);
        if (matrix.elements[12] === tx * far.tileSize) return { visible: batch.getVisibleAt(i) };
      }
    }
  };
  expect(tile(0, "far")?.visible).toBe(false);
  expect(tile(0, "coarse")).toBeDefined();
  expect(tile(1000, "far")?.visible).toBe(true);
  expect(tile(1000, "coarse")).toBeUndefined();
  world.update(4002, 2);
  for (let i = 0; i < 5; i++) await settle();
  expect(tile(1000, "far")?.visible).toBe(false);
  expect(tile(1000, "coarse")).toBeDefined();
  expect(world.groundHeight(4001, 1)).not.toBeCloseTo(40, 1);
  expect(tile(0, "far")?.visible).toBe(true);
  expect(tile(0, "coarse")).toBeUndefined();
  expect(world.groundHeight(41, 1)).toBeCloseTo(40, 1);
});

test("a detailed tile is fetched only where its sector is held, however near", async () => {
  // tile 16 is 64 m off, well within reach of the detailed ground: fetched with its sector (1_0) held, not without
  for (const [radius, fetched] of [[100, true], [0, false]] as const) {
    const asked: string[] = [];
    const world = await loadWorld(far, "world/", farFetch(asked), { x: 0, z: 0 }, { sectorRadius: radius });
    for (let i = 0; i < 3; i++) {
      world.update(2, 2);
      await settle();
    }
    expect(asked).toContain("world/tiles/0_0/height.bin");
    expect(asked.includes("world/tiles/16_0/height.bin")).toBe(fetched);
  }
});

test("every sector held (the native bake): the whole 4 m file, and no far level, as before", async () => {
  const asked: string[] = [];
  const world = await loadWorld(far, "world/", farFetch(asked), { x: 0, z: 0 });
  expect(asked).toContain("world/coarse.bin");
  expect(asked).not.toContain("world/far.bin");
  expect(world.groundHeight(4001, 1)).toBeCloseTo(60, 1);
  expect(world.group.getObjectByName("tile:1000_0:far")).toBeUndefined();
});

test("a far level that won't load: reported, and the whole 4 m file used instead (no ground lost)", async () => {
  const asked: string[] = [];
  const base = farFetch(asked);
  const broken = async (url: string) => (url.endsWith("far.bin") ? json("<!doctype html>") : base(url));
  const world = await loadWorld(far, "world/", broken, { x: 0, z: 0 }, { sectorRadius: 0 });
  expect(world.failed.map((f) => f.key)).toContain("far");
  expect(asked).toContain("world/coarse.bin");
  expect(world.groundHeight(4001, 1)).toBeCloseTo(60, 1);
  expect(world.group.getObjectByName("tile:1000_0:coarse")).toBeDefined();
});

test("for the native bake (every sector held, farStandIns): the whole 4 m file and every tile's far stand-in too", async () => {
  const asked: string[] = [];
  const world = await loadWorld(far, "world/", farFetch(asked), { x: 0, z: 0 }, { farStandIns: true });
  expect(asked).toContain("world/coarse.bin");
  expect(asked).toContain("world/far.bin");
  expect(world.groundHeight(4001, 1)).toBeCloseTo(60, 1); // (the 4 m: held everywhere)
  for (const k of ["0_0", "1000_0"]) {
    expect(world.group.getObjectByName(`tile:${k}:coarse`)).toBeDefined();
    const f = world.group.getObjectByName(`tile:${k}:far`)!;
    expect(f.children.length).toBe(1); // (its own mesh, unbatched, as the coarse ones are for the bake)
  }
});

test("a bake shard's world (standInTiles): only its own tiles' stand-ins, both levels, but every tile's heights", async () => {
  const world = await loadWorld(far, "world/", farFetch([]), { x: 0, z: 0 }, { farStandIns: true, standInTiles: (tx) => tx < 10 });
  for (const k of ["0_0", "1_0"]) {
    expect(world.group.getObjectByName(`tile:${k}:coarse`)).toBeDefined();
    expect(world.group.getObjectByName(`tile:${k}:far`)).toBeDefined();
  }
  for (const k of ["10_0", "16_0", "1000_0"]) {
    expect(world.group.getObjectByName(`tile:${k}:coarse`)).toBeUndefined();
    expect(world.group.getObjectByName(`tile:${k}:far`)).toBeUndefined();
  }
  expect(world.groundHeight(4001, 1)).toBeCloseTo(60, 1); // (a tile without its stand-in: its 4 m heights still held)
});

test("once told how to read it, the ground's detailed heights wherever they're asked for, each tile read once", async () => {
  const world = await loadWorld(far, "world/", farFetch([]), { x: 2000, z: 0 }, { farStandIns: true });
  expect(world.groundHeight(4001, 1)).toBeCloseTo(60, 1); // (nobody near: its 4 m)
  const asked: string[] = [];
  const n = far.samples * far.samples;
  world.readGround((url) => {
    asked.push(url);
    return url.includes("1000_0") ? new Uint16Array(n).fill((85 - far.height.offset) / far.height.scale).buffer : undefined;
  });
  expect(world.groundHeight(4001, 1)).toBeCloseTo(85, 1);
  expect(world.groundHeight(4002, 2)).toBeCloseTo(85, 1);
  expect(world.groundHeight(5, 1)).toBeCloseTo(60, 1); // (no file: what's held)
  expect(asked.filter((u) => u.includes("1000_0"))).toHaveLength(1);
});

test("the far level is built only within its range of you (the rest is the backdrop's), and follows you", async () => {
  const world = await loadWorld(far, "world/", farFetch([]), { x: 0, z: 0 }, { sectorRadius: 0, farRange: 1000 });
  expect(world.group.getObjectByName("tile:1000_0:far")).toBeUndefined(); // (4 km off)
  expect(world.group.getObjectByName("tile:0_0:far")).toBeDefined();
  expect(world.groundHeight(4001, 1)).toBeCloseTo(40, 1); // (its heights are held all the same)
  world.update(4002, 2);
  for (let i = 0; i < 5; i++) await settle();
  expect(world.group.getObjectByName("tile:1000_0:far")).toBeDefined();
  expect(world.group.getObjectByName("tile:1000_0:far")!.visible).toBe(false); // (its 4 m held: hidden under it)
  expect(world.group.getObjectByName("tile:0_0:far")).toBeUndefined();
});

test("at half the render distance, the far ground's held half as far round you (a phone's memory); past the usual, no further", async () => {
  const at = (distance: number) => loadWorld(far, "world/", farFetch([]), { x: 0, z: 0 }, { sectorRadius: 0, farRange: 6000, distance });
  const half = await at(0.5);
  expect(half.group.getObjectByName("tile:0_0:far")).toBeDefined();
  expect(half.group.getObjectByName("tile:1000_0:far")).toBeUndefined(); // (4 km off: past 3)
  expect((await at(1)).group.getObjectByName("tile:1000_0:far")).toBeDefined();
  expect((await at(1.5)).group.getObjectByName("tile:1000_0:far")).toBeDefined();
  // the setting turned up as you play: the rest comes, without a step taken
  half.update(0, 0, 1);
  expect(half.group.getObjectByName("tile:1000_0:far")).toBeDefined();
});
