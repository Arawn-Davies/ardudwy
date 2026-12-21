import * as THREE from "three";
import { expect, test } from "vitest";
import { type Chunk, freeze, groupByChunk, groupPointsByChunk, streamChunks, updateVisibility } from "./chunks";

test("items are grouped by the 256 m chunk their point falls in", () => {
  const items = [{ x: 10, z: 10 }, { x: 300, z: 10 }, { x: -1, z: -1 }, { x: 200, z: 255 }];
  const groups = groupByChunk(items, (i) => i, 256);
  expect([...groups.keys()].sort()).toEqual(["-1_-1", "0_0", "1_0"]);
  expect(groups.get("0_0")).toEqual([items[0], items[3]]);
});

test("groups keep the order the items came in", () => {
  const items = [{ x: 5, z: 5, n: 2 }, { x: 6, z: 6, n: 1 }];
  expect(groupByChunk(items, (i) => i, 256).get("0_0")!.map((i) => i.n)).toEqual([2, 1]);
});

test("chunks beyond their range are hidden and nearer ones shown", () => {
  const parent = new THREE.Group();
  const chunks: Chunk[] = [
    { build: () => new THREE.Object3D(), parent, x: 100, z: 0, range: 500 },
    { build: () => new THREE.Object3D(), parent, x: 2000, z: 0, range: 500 },
  ];
  streamChunks(chunks, 0, 0, 1, Infinity);
  expect(chunks[0].object?.visible).toBe(true);
  expect(chunks[1].object).toBeUndefined(); // never built while out of range
  updateVisibility(chunks, 1900, 0);
  expect(chunks[0].object?.visible).toBe(false);
});

const mesh = () => new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());

test("a chunk is built only once you come within range, and added to its parent", () => {
  const parent = new THREE.Group();
  let builds = 0;
  const chunk: Chunk = { build: () => (builds++, mesh()), parent, x: 1000, z: 0, range: 500 };
  streamChunks([chunk], 0, 0, 1, Infinity);
  expect(builds).toBe(0);
  streamChunks([chunk], 600, 0, 1, Infinity);
  expect(builds).toBe(1);
  expect(parent.children).toContain(chunk.object);
  streamChunks([chunk], 600, 0, 1, Infinity);
  expect(builds).toBe(1); // kept, not rebuilt
});

test("only so many are built each frame, nearest first, so arriving somewhere new never stalls", () => {
  const parent = new THREE.Group();
  const chunks: Chunk[] = [300, 100, 200].map((x) => ({ build: mesh, parent, x, z: 0, range: 500 }));
  expect(streamChunks(chunks, 0, 0, 1, 1)).toBe(1);
  expect(chunks.map((c) => c.object !== undefined)).toEqual([false, true, false]);
  streamChunks(chunks, 0, 0, 1, 1);
  expect(chunks.map((c) => c.object !== undefined)).toEqual([false, true, true]);
});

test("a chunk left well behind is removed and its geometry freed; coming back builds it again", () => {
  const parent = new THREE.Group();
  const chunk: Chunk = { build: mesh, parent, x: 0, z: 0, range: 500 };
  streamChunks([chunk], 0, 0, 1, Infinity);
  const built = chunk.object as THREE.Mesh;
  let freed = false;
  built.geometry.addEventListener("dispose", () => (freed = true));
  streamChunks([chunk], 550, 0, 1, Infinity); // just out of range: hidden, kept for a quick return
  expect(chunk.object).toBe(built);
  expect(built.visible).toBe(false);
  streamChunks([chunk], 1000, 0, 1, Infinity); // well past it: freed
  expect(chunk.object).toBeUndefined();
  expect(freed).toBe(true);
  expect(parent.children).not.toContain(built);
  streamChunks([chunk], 0, 0, 1, Infinity);
  expect(chunk.object).toBeDefined();
});

test("a stand-in (coarse ground) is shown wherever its chunk isn't drawn", () => {
  const parent = new THREE.Group();
  const coarse = new THREE.Object3D();
  const chunk: Chunk = { build: mesh, parent, x: 0, z: 0, range: 500, standIn: coarse };
  streamChunks([chunk], 2000, 0, 1, Infinity);
  expect(coarse.visible).toBe(true);
  streamChunks([chunk], 0, 0, 1, 0); // in range but not built yet this frame
  expect(coarse.visible).toBe(true);
  streamChunks([chunk], 0, 0, 1, 1);
  expect(coarse.visible).toBe(false);
});

import { splitAtTiles } from "./chunks";

test("a long line is cut where it crosses from one tile to the next, each piece wholly in its tile", () => {
  // from tile 0_0 across into 1_0 and 2_0, and a bend down into 2_1
  const pieces = splitAtTiles([10, 10, 600, 10, 600, 300], 256);
  expect(pieces.map((p) => p.key)).toEqual(["0_0", "1_0", "2_0", "2_1"]);
  for (const p of pieces) {
    const [tx, tz] = p.key.split("_").map(Number);
    for (let i = 0; i < p.points.length; i += 2) {
      expect(p.points[i]).toBeGreaterThanOrEqual(tx * 256 - 1e-6);
      expect(p.points[i]).toBeLessThanOrEqual((tx + 1) * 256 + 1e-6);
      expect(p.points[i + 1]).toBeGreaterThanOrEqual(tz * 256 - 1e-6);
      expect(p.points[i + 1]).toBeLessThanOrEqual((tz + 1) * 256 + 1e-6);
    }
  }
  // the pieces join up end to end: nothing is lost
  for (let k = 1; k < pieces.length; k++) {
    const a = pieces[k - 1].points, b = pieces[k].points;
    expect(b[0]).toBeCloseTo(a[a.length - 2], 6);
    expect(b[1]).toBeCloseTo(a[a.length - 1], 6);
  }
});

test("a line within one tile stays whole", () => {
  expect(splitAtTiles([10, 10, 50, 60, 100, 20], 256)).toEqual([{ key: "0_0", points: [10, 10, 50, 60, 100, 20] }]);
});

test("a chunk built is placed once, in its parent's place, and not worked out again every frame", () => {
  const parent = new THREE.Group();
  parent.position.set(0, 5, 0);
  freeze(parent);
  const piece = new THREE.Object3D();
  piece.position.set(100, 0, 0);
  const inside = new THREE.Object3D();
  inside.position.set(0, 0, 3);
  piece.add(inside);
  const chunks: Chunk[] = [{ build: () => piece, parent, x: 100, z: 0, range: 500 }];
  streamChunks(chunks, 0, 0, 1, Infinity);
  expect(new THREE.Vector3().setFromMatrixPosition(inside.matrixWorld).toArray()).toEqual([100, 5, 3]);
  expect(piece.matrixAutoUpdate || inside.matrixAutoUpdate).toBe(false);
});

test("frozen scenery is skipped by the scene's matrix update each frame", () => {
  const scene = new THREE.Scene();
  const world = new THREE.Group();
  world.add(new THREE.Object3D());
  scene.add(world);
  freeze(world);
  expect(world.matrixWorldAutoUpdate).toBe(false);
  const child = world.children[0];
  const before = child.matrixWorld.clone();
  child.position.x = 50; // (nothing moves it, but if it did, it would stay where it was placed)
  scene.updateMatrixWorld();
  expect(child.matrixWorld.equals(before)).toBe(true);
});

test("plants (x, z, then a third value: triples) grouped by chunk: each chunk's own, in their order, as groupByChunk would", () => {
  const pts = new Float32Array([10, 10, 1, 300, 10, 2, 20, 20, 3, -5, 10, 4, 310, 520, 5]);
  const got = groupPointsByChunk(pts, 256);
  const want = groupByChunk([0, 1, 2, 3, 4], (i) => ({ x: pts[i * 3], z: pts[i * 3 + 1] }), 256);
  expect([...got.keys()].sort()).toEqual([...want.keys()].sort());
  for (const [key, list] of want) expect([...got.get(key)!]).toEqual(list.flatMap((i) => [...pts.subarray(i * 3, i * 3 + 3)]));
});

test("a ChunkList drops a set of chunks at once (a layer's left behind): gone from the list and its index, the rest in order", async () => {
  const { ChunkList } = await import("./chunks");
  const mk = (x: number): Chunk => ({ x, z: 0, range: 100, build: () => new THREE.Object3D() }) as Chunk;
  const list = new ChunkList();
  const cs = [mk(0), mk(10), mk(2000), mk(20), mk(3000)];
  list.push(...cs);
  list.removeAll(new Set([cs[1], cs[4]]));
  expect([...list]).toEqual([cs[0], cs[2], cs[3]]);
  expect(list.near(3000, 0, 50).has(cs[4]), "out of the index too").toBe(false);
  expect(list.near(0, 0, 50).has(cs[0])).toBe(true);
});

test("a chunk with a far form: in full near, its far form (built when first wanted) beyond, nothing past that", async () => {
  const { ChunkList } = await import("./chunks");
  const parent = new THREE.Group();
  let nears = 0, fars = 0;
  const c = { x: 0, z: 0, range: 500, parent, build: () => (nears++, new THREE.Object3D()), far: { range: 3000, build: () => (fars++, new THREE.Object3D()) } } as Chunk;
  const list = new ChunkList();
  list.push(c);
  streamChunks(list, 0, 200, 1, 10); // near: the full one, no far form made
  expect([nears, fars, c.object?.visible]).toEqual([1, 0, true]);
  streamChunks(list, 0, 1500, 1, 10); // beyond its range: its far form made and shown, the full one hidden
  expect([fars, c.far!.object?.visible, c.object?.visible ?? false]).toEqual([1, true, false]); // (hidden, or let go)
  streamChunks(list, 0, 2000, 1, 10); // still far: the same far form, not made again
  expect(fars).toBe(1);
  streamChunks(list, 0, 3500, 1, 10); // past the far range: hidden
  expect(c.far!.object?.visible ?? false).toBe(false);
  streamChunks(list, 0, 20000, 1, 10); // well past: let go
  expect(c.far!.object).toBeUndefined();
  // coming back from far off: the far form shows until the full one is made (a budget of none here)
  streamChunks(list, 0, 1500, 1, 10);
  expect(c.far!.object?.visible).toBe(true);
});
