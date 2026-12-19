import * as THREE from "three";
import { expect, test } from "vitest";
import { type Chunk, ChunkList, streamChunks } from "./chunks";

/** A small seeded random, so the walk's the same each run. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** A world's worth of chunks (some with stand-ins, some not ready yet), the same twice over. */
function makeChunks(seed: number): { list: Chunk[]; order: string[] } {
  const r = rng(seed);
  const list: Chunk[] = [];
  const order: string[] = [];
  const ranges = [450, 600, 700, 1200, 1500, 3500];
  for (let i = 0; i < 1500; i++) {
    const id = `c${i}`;
    const parent = new THREE.Group();
    const ready = r() < 0.9;
    // (a few on the very same spot: their order then decides which is built first)
    const x = i % 97 === 0 ? 1000 : Math.round((r() - 0.5) * 30000), z = i % 97 === 0 ? 1000 : Math.round((r() - 0.5) * 30000);
    list.push({
      build: () => {
        order.push(id);
        const o = new THREE.Object3D();
        o.name = id;
        return o;
      },
      parent,
      x,
      z,
      range: ranges[Math.floor(r() * ranges.length)],
      standIn: r() < 0.3 ? new THREE.Object3D() : undefined,
      ready: () => ready,
    });
  }
  return { list, order };
}

const state = (cs: Chunk[]) => cs.map((c) => `${c.object ? (c.object.visible ? "shown" : "hidden") : "-"}/${c.standIn ? (c.standIn.visible ? "s" : "x") : ""}`).join(",");

test("streaming through the chunks' index shows, builds and frees exactly what looking at every chunk did", () => {
  const plain = makeChunks(7), indexed = makeChunks(7);
  const list = new ChunkList();
  for (const c of indexed.list) list.push(c);
  const r = rng(99);
  let x = 0, z = 0;
  for (let step = 0; step < 400; step++) {
    // a walk, with jumps (a teleport) now and then, and the distance setting changing
    if (r() < 0.03) { x = (r() - 0.5) * 30000; z = (r() - 0.5) * 30000; } else { x += (r() - 0.5) * 400; z += (r() - 0.5) * 400; }
    const distance = step % 50 < 25 ? 1 : 1.5;
    const budget = step === 0 ? Infinity : 2;
    // chunks come and go as tiles load and drop (world.ts: pushed, and spliced out)
    if (step % 40 === 20) {
      const k = Math.floor(r() * plain.list.length);
      const [a] = plain.list.splice(k, 1), [b] = list.splice(k, 1);
      if (a.object) a.parent.remove(a.object);
      if (b.object) b.parent.remove(b.object);
    }
    expect(streamChunks(list, x, z, distance, budget)).toBe(streamChunks(plain.list, x, z, distance, budget));
    expect(state(list)).toBe(state(plain.list));
  }
  expect(indexed.order).toEqual(plain.order);
  expect(plain.order.length).toBeGreaterThan(100);
});
