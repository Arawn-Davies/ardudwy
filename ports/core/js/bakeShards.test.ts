import { describe, expect, test } from "vitest";
import { mergeShard, type ShardOut } from "./bakeShards";

describe("the native bake's blocks joined", () => {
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

test("a big world's blocks: each one's offsets moved past 4 GiB, its stand-ins to where they've come", () => {
  const units: ShardOut["units"] = [{ meshes: [] }];
  const start = { pre: 1, preBytes: 1024 };
  const stride = 8 * 1024 * 1024, rows = 1025, blocks = 8;
  let base = start.preBytes, at = 0;
  for (let k = 0; k < blocks; k++) {
    const own = Math.floor((rows * (k + 1)) / blocks) - at;
    const shard: ShardOut = { pre: 1, preBytes: 0, parts: [{ file: "block" + k, at: 0 }], packed: own * stride, units: [] };
    for (let i = 0; i < own; i++)
      shard.units.push({ kind: "standin", meshes: [] }, { kind: "chunk", standIn: 1 + 2 * i, meshes: [{ position: [stride * i, 50, 100], normal: [stride * i + 50, 20, 40] }] });
    const joined = mergeShard(units, shard, start, base);
    expect(joined.parts[0].at).toBe(base);
    base = joined.packed;
    at += own;
  }
  expect(base).toBe(start.preBytes + rows * stride);
  expect(units).toHaveLength(1 + 2 * rows);
  for (let i = 0; i < rows; i++) {
    expect(units[2 + i * 2].standIn).toBe(1 + i * 2);
    expect(units[2 + i * 2].meshes[0].position[0]).toBe(start.preBytes + stride * i);
  }
});
