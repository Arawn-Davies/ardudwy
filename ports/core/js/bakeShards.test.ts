import { describe, expect, test } from "vitest";
import { bandOf, mergeShard, shardOf, type ShardOut } from "./bakeShards";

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

  test("a shard whose shared start isn't this one's is refused (the ground built differently: its blocks would be wrong)", () => {
    const shard = { pre: 2, preBytes: 99, parts: [], packed: 99, units: [] } as never;
    expect(() => mergeShard([], shard, { pre: 2, preBytes: 100 }, 0)).toThrow(/shared start/);
  });
});
