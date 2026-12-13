import { expect, test } from "vitest";
import { createWorldMirror } from "./portWorld";

// a tiny world, as the loader's own tests use: three 4 m tiles, a road, a building, the castle
const manifest = {
  version: 1,
  origin: { e: 258100, n: 331250 },
  tileSize: 4,
  samples: 5,
  height: { scale: 0.02, offset: -100 },
  tiles: [
    { tx: -1, tz: 0, file: "tiles/-1_0/height.bin" },
    { tx: 0, tz: 0, file: "tiles/0_0/height.bin" },
    { tx: 1, tz: 0, file: "tiles/1_0/height.bin" },
  ],
  backdrop: { file: "backdrop/height.bin", samples: 5, spacing: 50 },
  attribution: [],
  structures: [{ name: "Castell", file: "structures/castle.bin", cols: 2, rows: 1, cell: 1, x: 1, z: 1 }],
  roads: { file: "roads.json" },
  buildings: { file: "buildings.json" },
};
const text = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
const files: Record<string, ArrayBuffer> = {
  "world/manifest.json": text(JSON.stringify(manifest)),
  "world/roads.json": text(JSON.stringify({ roads: [{ id: "1:0", kind: "residential", width: 2, points: [1, 1, 3, 1] }] })),
  "world/buildings.json": text(JSON.stringify({ buildings: [{ id: 1, base: 0, top: 6, points: [1, 1, 2, 1, 2, 2, 1, 2] }] })),
  "world/structures/castle.bin": new Uint16Array([8000, 0]).buffer,
};
const read = (p: string) => files[p] ?? new Uint16Array(25).fill(5000).buffer;
const settle = () => new Promise((r) => setTimeout(r, 0));

test("the web game's world loads and mirrors: meshes with their arrays, matrices and colours", async () => {
  const w = createWorldMirror(read, 0, 0);
  for (let k = 0; k < 20 && !w.ready(); k++) await settle();
  expect(w.error()).toBe("");
  expect(w.ready()).toBe(true);
  const first = w.sync(0, 0);
  expect(first.add.length).toBeGreaterThan(3);
  const names = first.add.map((m) => m.name).join(" ");
  expect(names).toMatch(/buildings/);
  for (const m of first.add) {
    expect(m.position.length % 3).toBe(0);
    expect(m.matrix.length).toBe(16);
  }
  // nothing new the second time round, and the ground is the web game's
  const again = w.sync(0, 0);
  expect(again.add).toHaveLength(0);
  expect(again.remove).toHaveLength(0);
  expect(w.floorAt(1, 1)).toBeCloseTo(0, 0);
});

test("a missing manifest is an error, not a hang", () => {
  const w = createWorldMirror(() => undefined, 0, 0);
  expect(w.error()).toMatch(/manifest/);
});
