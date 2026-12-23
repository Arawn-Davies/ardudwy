import { describe, expect, test } from "vitest";
import { bandOf, mergeShard, shardHold, shardOf, type ShardOut } from "./bakeShards";

describe("the native bake in shards (several processes, a band of the map's tile rows each)", () => {
  test("which shard this is: ARDUDWY_BAKE_SHARD k/n, else the one", () => {
    expect(shardOf(undefined)).toEqual({ k: 0, n: 1 });
    expect(shardOf("2/4")).toEqual({ k: 2, n: 4 });
    expect(() => shardOf("4/4")).toThrow();
    expect(() => shardOf("x")).toThrow();
  });

  test("the bands: contiguous rows, about as many tiles each, every row (and beyond the edges) in one", () => {
    // rows 0..9, row 5 very full
    const tzs = [0, 1, 2, 3, 4, 5, 5, 5, 5, 5, 5, 6, 7, 8, 9];
    const band = bandOf(tzs, 3);
    const counts = [0, 0, 0];
    for (const tz of tzs) counts[band(tz)]++;
    expect(counts.reduce((a, b) => a + b)).toBe(tzs.length);
    for (let tz = 1; tz < 10; tz++) expect(band(tz)).toBeGreaterThanOrEqual(band(tz - 1)); // (contiguous)
    expect(band(-50)).toBe(0);
    expect(band(500)).toBe(2);
    expect(Math.max(...counts)).toBeLessThanOrEqual(7);
    expect(bandOf(tzs, 1)(5)).toBe(0);
  });

  test("a shard's units joined on: their blocks past the shared start moved after what's packed, stand-ins renumbered", () => {
    // every shard builds the same first units (the ground: P of them, preBytes packed), then its own
    const P = 2;
    const preBytes = 100;
    const mesh = (at: number) => ({ position: [at, 10, 20], normal: [at + 10, 5, 9], index: [40, 4, 8] }) as never;
    const units: { standIn?: number; meshes: never[] }[] = [{ meshes: [] }, { meshes: [] }, { meshes: [] }]; // (shard 0's: 3 so far)
    const shard: ShardOut = {
      pre: P,
      preBytes,
      parts: [
        { file: "pack.s1.bin", at: 100 },
        { file: "pack.s1.1.bin", at: 160 },
      ],
      packed: 200,
      units: [
        { kind: "chunk", meshes: [mesh(100)], standIn: 1 }, // (a pre-loop stand-in: kept)
        { kind: "standin", meshes: [mesh(150)] },
        { kind: "chunk", meshes: [mesh(170)], standIn: P + 1 }, // (its own: the one before)
      ],
    } as never;
    const got = mergeShard(units as never, shard, { pre: P, preBytes }, 500);
    expect(got.packed).toBe(600); // (500 + the 100 its own)
    expect(got.parts).toEqual([
      { file: "pack.s1.bin", at: 500 },
      { file: "pack.s1.1.bin", at: 560 },
    ]);
    expect(units).toHaveLength(6);
    const [a, b, c] = units.slice(3) as never as { standIn?: number; meshes: { position: number[]; normal: number[]; index: number[] }[] }[];
    expect(a.standIn).toBe(1);
    expect(a.meshes[0].position).toEqual([500, 10, 20]);
    expect(a.meshes[0].normal).toEqual([510, 5, 9]);
    expect(a.meshes[0].index).toEqual([40, 4, 8]); // (a block of the shared start: where it was)
    expect(b.meshes[0].position).toEqual([550, 10, 20]);
    expect(c.standIn).toBe(4);
    expect(c.meshes[0].position).toEqual([570, 10, 20]);
  });

  test("a later shard that built no shared start (none of its bytes): every block its own, moved after what's packed", () => {
    // (shard 0's start: 1 unit, 100 bytes; the later shard's: the same 1 unit, built empty, 0 bytes)
    const units: { standIn?: number; meshes: never[] }[] = [{ meshes: [] }, { meshes: [] }];
    const mesh = (at: number) => ({ position: [at, 10, 20], index: [at + 10, 4, 8] }) as never;
    const shard = {
      pre: 1,
      preBytes: 0,
      parts: [{ file: "pack.s1.bin", at: 0 }],
      packed: 60,
      units: [{ kind: "standin", meshes: [mesh(0)] }, { kind: "chunk", meshes: [mesh(30)], standIn: 1 }],
    } as never;
    const got = mergeShard(units as never, shard, { pre: 1, preBytes: 100 }, 500);
    expect(got.packed).toBe(560);
    expect(got.parts).toEqual([{ file: "pack.s1.bin", at: 500 }]);
    const [s, c] = units.slice(2) as never as { standIn?: number; meshes: { position: number[]; index: number[] }[] }[];
    expect(s.meshes[0].position).toEqual([500, 10, 20]); // (its first block, at 0: its own, never the start's)
    expect(s.meshes[0].index).toEqual([510, 4, 8]);
    expect(c.meshes[0].position).toEqual([530, 10, 20]);
    expect(c.standIn).toBe(2); // (its own stand-in, renumbered)
  });

  test("a shard whose shared start isn't this one's is refused (the ground built differently: its blocks would be wrong)", () => {
    const shard = { pre: 2, preBytes: 99, parts: [], packed: 99, units: [] } as never;
    expect(() => mergeShard([], shard, { pre: 2, preBytes: 100 }, 0)).toThrow(/shared start/);
  });
});

test("a later shard holds its rows and a margin either side: the tiles' 4 m heights, and the sectors over them", () => {
  // tiles of 256 m, sectors of 4096 m (16 rows); this shard's rows 20 to 30, a margin of 4: rows 16 to 34
  const held = shardHold({ tz0: 20, tz1: 30 }, 4, 256, 4096);
  expect([15, 16, 34, 35].map(held.row)).toEqual([false, true, true, false]);
  // sector 0 is rows 0 to 15 (not held), 1 is 16 to 31, 2 is 32 to 47 (both held), 3 is 48 on (not)
  expect([0, 1, 2, 3].map(held.sector)).toEqual([false, true, true, false]);
  // negative rows and sectors: rows -3 to -1, margin 1 (-4 to 0): sectors -1 (rows -16 to -1) and 0
  const south = shardHold({ tz0: -3, tz1: -1 }, 1, 256, 4096);
  expect([-5, -4, 0, 1].map(south.row)).toEqual([false, true, true, false]);
  expect([-2, -1, 0, 1].map(south.sector)).toEqual([false, true, true, false]);
});

test("a tall region retains every sector at band joins and moves offsets beyond 4 GiB", () => {
  const rows = Array.from({ length: 1025 }, (_, i) => i - 513);
  const band = bandOf(rows, 8);
  const units: ShardOut["units"] = [{ meshes: [] }];
  const start = { pre: 1, preBytes: 1024 };
  const stride = 8 * 1024 * 1024;
  let base = start.preBytes;
  for (let k = 0; k < 8; k++) {
    const own = rows.filter(z => band(z) === k);
    const hold = shardHold({ tz0: own[0], tz1: own[own.length - 1] }, 2, 256, 4096);
    for (let z = own[0] - 2; z <= own[own.length - 1] + 2; z++)
      if (!hold.row(z) || !hold.sector(Math.floor(z / 16))) throw new Error("Missing margin at row " + z);
    const shard: ShardOut = {
      pre: 1, preBytes: 0, parts: [{file: "band" + k, at: 0}], packed: own.length * stride, units: [],
    };
    for (const [i] of own.entries()) {
      shard.units.push({ kind: "standin", meshes: [] }, {
        kind: "chunk", standIn: 1 + 2 * i,
        meshes: [{ position: [stride * i, 50, 100], normal: [stride * i + 50, 20, 40] }],
      });
    }
    const joined = mergeShard(units, shard, start, base);
    expect(joined.parts[0].at).toBe(base);
    base = joined.packed;
  }
  expect(base).toBe(start.preBytes + rows.length * stride);
  expect(units).toHaveLength(1 + 2 * rows.length);
  for (const [i] of rows.entries()) {
    const chunk = units[2 + i * 2];
    expect(chunk.standIn).toBe(1 + i * 2);
    expect(chunk.meshes[0].position[0]).toBe(start.preBytes + stride * i);
  }
});
