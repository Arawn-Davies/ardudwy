import * as THREE from "three";
import { streamChunks } from "./chunks";
import { expect, test } from "vitest";
import type { WorldManifest } from "./manifest";
import { loadWorld } from "./world";

/** Load the world and build everything in range of the origin, as the game does before its first frame. */
async function loadNear(...args: Parameters<typeof loadWorld>) {
  const world = await loadWorld(...args);
  streamChunks(world.chunks, 0, 0, 1, Infinity);
  return world;
}

const manifest: WorldManifest = {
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
  structures: [],
};

const withExtras: WorldManifest = {
  ...manifest,
  roads: { file: "roads.json" },
  buildings: { file: "buildings.json" },
  structures: [{ name: "Castell", file: "structures/castle.bin", cols: 2, rows: 1, cell: 1, x: 1, z: 1 }],
};
const roadsJson = JSON.stringify({ roads: [{ id: "1:0", kind: "residential", width: 2, points: [1, 1, 3, 1] }] });
const text = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
const buildingsJson = JSON.stringify({
  buildings: [{ id: 1, base: 0, top: 6, points: [1, 1, 2, 1, 2, 2, 1, 2] }],
});
const extrasFetch = async (url: string) => {
  if (url.endsWith("roads.json")) return text(roadsJson);
  if (url.endsWith("buildings.json")) return text(buildingsJson);
  if (url.includes("castle")) return new Uint16Array([8000, 0]).buffer;
  return grid(5);
};

const grid = (n: number) => new Uint16Array(n * n).fill(5000).buffer;
const okFetch = async (url: string) => (url.includes("backdrop") ? grid(5) : grid(5));

test("loadWorld positions each tile at its origin", async () => {
  const { group, failed } = await loadNear(manifest, "world/", okFetch);
  expect(failed).toEqual([]);
  // each tile's detail is chosen by distance from its centre, so that is where it is anchored
  const west = group.getObjectByName("tile:-1_0")!;
  expect([west.position.x, west.position.y, west.position.z]).toEqual([-2, 0, 2]);
  expect(group.getObjectByName("tile:1_0")!.position.x).toBe(6);
  const level = (west as unknown as { levels: { object: { position: { x: number; z: number } } }[] }).levels[0].object;
  expect([level.position.x, level.position.z]).toEqual([-2, -2]); // so its corner is still at the tile's origin
});

test("loadWorld requests files relative to the base url", async () => {
  const seen: string[] = [];
  await loadNear(manifest, "world/", async (url) => {
    seen.push(url);
    return grid(5);
  });
  expect(seen.sort()).toEqual([
    "world/airfield.json", // optional: the airfield, where it's been built
    "world/backdrop/height.bin",
    "world/tiles/-1_0/height.bin",
    "world/tiles/0_0/height.bin",
    "world/tiles/1_0/height.bin",
  ]);
});

test("loadWorld reports a failed tile and still loads the rest", async () => {
  const { group, failed } = await loadNear(manifest, "world/", async (url) => {
    if (url.includes("-1_0")) throw new Error("HTTP 404");
    if (url.includes("0_0")) return new ArrayBuffer(6);
    return grid(5);
  });
  expect(failed).toEqual([
    { key: "-1_0", reason: "HTTP 404" },
    { key: "0_0", reason: "expected 50 bytes, got 6" },
  ]);
  expect(group.getObjectByName("tile:1_0")).toBeDefined();
  expect(group.getObjectByName("tile:-1_0")).toBeUndefined();
  expect(group.getObjectByName("backdrop")).toBeDefined();
});

test("loadWorld adds the backdrop centred on the origin", async () => {
  const { group } = await loadNear(manifest, "world/", okFetch);
  const b = group.getObjectByName("backdrop")!;
  expect([b.position.x, b.position.z]).toEqual([-100, -100]);
});

test("loadWorld reports a failed backdrop and keeps the tiles", async () => {
  const { group, failed } = await loadNear(manifest, "world/", async (url) => {
    if (url.includes("backdrop")) throw new Error("HTTP 500");
    return grid(5);
  });
  expect(failed).toEqual([{ key: "backdrop", reason: "HTTP 500" }]);
  expect(group.getObjectByName("tile:0_0")).toBeDefined();
});

test("groundHeight returns terrain height under a world position", async () => {
  const { groundHeight } = await loadNear(manifest, "world/", async (url) =>
    url.includes("0_0") ? new Uint16Array(25).fill(6000).buffer : grid(5),
  );
  expect(groundHeight(1, 1)).toBeCloseTo(20);
  expect(groundHeight(-1, 1)).toBeCloseTo(0);
  expect(groundHeight(9999, 9999)).toBe(0);
});

test("loadWorld adds roads draped on the terrain", async () => {
  const { group, failed } = await loadNear(withExtras, "world/", extrasFetch);
  expect(failed).toEqual([]);
  const roads = group.getObjectByName("roads")!;
  expect(roads.children.map((c) => c.name)).toEqual(["roads:paved:0_0", "roads:street:0_0"]);
});

test("a road running just over the last tile's edge stays at the edge's height", async () => {
  // (the last tile ends at x 8, 20 m up; the backdrop beyond is at 0)
  const over = JSON.stringify({ roads: [{ id: "1:0", kind: "residential", width: 2, points: [5, 2, 11, 2] }] });
  const { group } = await loadNear(withExtras, "world/", async (url) =>
    url.endsWith("roads.json") ? text(over) : url.includes("backdrop") ? grid(5) : url.includes("tiles/") ? new Uint16Array(25).fill(6000).buffer : extrasFetch(url),
  );
  const heights: number[] = [];
  group.getObjectByName("roads")!.traverse((o) => {
    const p = (o as THREE.Mesh).geometry?.attributes.position;
    for (let k = 0; p && k < p.count; k++) heights.push(p.getY(k));
  });
  expect(heights.length).toBeGreaterThan(8);
  expect(Math.min(...heights)).toBeGreaterThan(19.9);
});

test("loadWorld places a structure at its world position", async () => {
  const { group } = await loadNear(withExtras, "world/", extrasFetch);
  const castle = group.getObjectByName("structure:Castell")!;
  expect([castle.position.x, castle.position.z]).toEqual([1, 1]);
});

test("loadWorld reports failed roads and structures and keeps the terrain", async () => {
  const { group, failed } = await loadNear(withExtras, "world/", async (url) => {
    if (url.endsWith("roads.json")) return text("<html>");
    if (url.endsWith("buildings.json")) return text('{"buildings":[{"id":1}]}');
    if (url.includes("castle")) throw new Error("HTTP 404");
    return grid(5);
  });
  expect(failed.map((f) => f.key)).toEqual(["roads", "buildings", "structure:Castell"]);
  expect(failed[1].reason).toMatch(/buildings\[0\]\.base/);
  expect(failed[2].reason).toBe("HTTP 404");
  expect(group.getObjectByName("tile:0_0")).toBeDefined();
});

test("loadWorld without roads or structures adds neither", async () => {
  const { group } = await loadNear(manifest, "world/", okFetch);
  expect(group.getObjectByName("roads")).toBeUndefined();
});

test("loadWorld adds building walls and roofs", async () => {
  const { group } = await loadNear(withExtras, "world/", extrasFetch);
  const buildings = group.getObjectByName("buildings:0_0")!;
  expect(buildings.children.map((c) => c.name)).toEqual([
    "buildings:walls:0_0",
    "buildings:roofs:0_0",
    "buildings:trim:0_0", // window frames and doors, one mesh
    "buildings:glass:0_0",
  ]);
});

// A backdrop that slopes: sample (j, i) of the 5 x 5, 50 m grid is 10 m * i + 1 m * j,
// so height = 22 + x / 5 + z / 50 for world x, z in -100..100.
const slopedBackdrop = () => {
  const raw = new Uint16Array(25);
  for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) raw[j * 5 + i] = 5000 + (10 * i + j) * 50;
  return raw.buffer;
};
const slopedFetch = async (url: string) => (url.includes("backdrop") ? slopedBackdrop() : grid(5));

test("groundHeight falls back to the backdrop outside the detailed tiles", async () => {
  // tiles cover x -4..8, z 0..4 at 0 m
  const { groundHeight } = await loadNear(manifest, "world/", slopedFetch);
  expect(groundHeight(60, -80)).toBeCloseTo(22 + 12 - 1.6);
  expect(groundHeight(-80, 60)).toBeCloseTo(22 - 16 + 1.2);
  expect(groundHeight(100, 100)).toBeCloseTo(44); // the last sample is still the backdrop
  expect(groundHeight(1, 1)).toBeCloseTo(0); // a tile wins where there is one
  expect(groundHeight(100.5, 0)).toBe(0); // beyond everything
  expect(groundHeight(9999, 9999)).toBe(0);
});

test("floorHeight never drops below the detailed terrain's edge just outside it", async () => {
  // tiles at 30 m; the backdrop under and around them has been lowered to 5 m
  const tiles30 = new Uint16Array(25).fill(6500).buffer;
  const low = new Uint16Array(25).fill(5250).buffer;
  const { floorHeight, groundHeight } = await loadNear(manifest, "world/", async (url) =>
    url.includes("backdrop") ? low : tiles30,
  );
  expect(groundHeight(9, 2)).toBeCloseTo(5); // 1 m east of the tiles: the lowered backdrop
  expect(floorHeight(9, 2)).toBeCloseTo(30); // but the floor holds at the tile edge
  expect(floorHeight(2, -1)).toBeCloseTo(30); // and 1 m north
  expect(floorHeight(2, 2)).toBeCloseTo(30); // on the tiles it is the terrain
  expect(floorHeight(90, 2)).toBeCloseTo(5); // well clear of the tiles it is the backdrop
});

test("floorHeight follows the backdrop where that is higher than the tile edge", async () => {
  const { floorHeight } = await loadNear(manifest, "world/", slopedFetch);
  expect(floorHeight(9, 2)).toBeCloseTo(22 + 9 / 5 + 2 / 50);
});

test("loadWorld adds still water", async () => {
  const withWater: WorldManifest = { ...manifest, water: { file: "water.json" } };
  const waterJson = JSON.stringify({ water: [{ id: 3, level: 1, points: [1, 1, 2, 1, 2, 2] }] });
  const { group, failed } = await loadNear(withWater, "world/", async (url) =>
    url.endsWith("water.json") ? text(waterJson) : grid(5),
  );
  expect(failed).toEqual([]);
  expect(group.getObjectByName("water")).toBeDefined();
});

test("loadWorld reports unreadable water and keeps the terrain", async () => {
  const withWater: WorldManifest = { ...manifest, water: { file: "water.json" } };
  const { group, failed } = await loadNear(withWater, "world/", async (url) =>
    url.endsWith("water.json") ? text("{}") : grid(5),
  );
  expect(failed.map((f) => f.key)).toEqual(["water"]);
  expect(group.getObjectByName("tile:0_0")).toBeDefined();
});

test("loadWorld plants trees and bushes on the ground", async () => {
  const withPlants: WorldManifest = {
    ...manifest,
    vegetation: {
      trees: { file: "vegetation/trees.bin", count: 2 },
      bushes: { file: "vegetation/bushes.bin", count: 0 },
    },
  };
  const { group, failed } = await loadNear(withPlants, "world/", async (url) => {
    if (url.endsWith("trees.bin")) return new Float32Array([1, 1, 8, 2, 2, 9]).buffer;
    if (url.endsWith("bushes.bin")) return new ArrayBuffer(0);
    return grid(5);
  });
  expect(failed).toEqual([]);
  expect((group.getObjectByName("vegetation:trees:0_0") as unknown as { count: number }).count).toBe(2);
  expect(group.getObjectByName("vegetation")!.children).toHaveLength(1);
});

test("loadWorld reports a plant file that does not match its count", async () => {
  const withPlants: WorldManifest = {
    ...manifest,
    vegetation: {
      trees: { file: "vegetation/trees.bin", count: 5 },
      bushes: { file: "vegetation/bushes.bin", count: 0 },
    },
  };
  const { failed } = await loadNear(withPlants, "world/", async (url) => {
    if (url.endsWith("trees.bin")) return new Float32Array([1, 1, 8]).buffer;
    if (url.endsWith("bushes.bin")) return new ArrayBuffer(0);
    return grid(5);
  });
  expect(failed).toEqual([{ key: "vegetation:trees", reason: "expected 5 plants, got 1" }]);
});

test("loadWorld splits roads, buildings and plants by chunk and gives each a draw distance", async () => {
  const spread: WorldManifest = {
    ...manifest,
    roads: { file: "roads.json" },
    buildings: { file: "buildings.json" },
    vegetation: {
      trees: { file: "vegetation/trees.bin", count: 2 },
      bushes: { file: "vegetation/bushes.bin", count: 0 },
    },
  };
  const roads = JSON.stringify({
    roads: [
      { id: "1:0", kind: "residential", width: 2, points: [1, 1, 3, 1] },
      { id: "2:0", kind: "residential", width: 2, points: [5, 1, 7, 1] },
    ],
  });
  const buildings = JSON.stringify({
    buildings: [
      { id: 1, base: 0, top: 6, points: [1, 1, 2, 1, 2, 2, 1, 2] },
      { id: 2, base: 0, top: 6, points: [-3, 1, -2, 1, -2, 2, -3, 2] },
    ],
  });
  const { group, chunks, failed } = await loadNear(spread, "world/", async (url) => {
    if (url.endsWith("roads.json")) return text(roads);
    if (url.endsWith("buildings.json")) return text(buildings);
    if (url.endsWith("trees.bin")) return new Float32Array([1, 1, 8, 6, 2, 9]).buffer;
    if (url.endsWith("bushes.bin")) return new ArrayBuffer(0);
    return grid(5);
  });
  expect(failed).toEqual([]);
  // nothing is built until it's wanted; build everything in range of the origin
  // tiles (and so chunks) are 4 m in this manifest
  expect(group.getObjectByName("roads")!.children.map((c) => c.name).sort()).toEqual([
    "roads:paved:0_0",
    "roads:paved:1_0",
    "roads:street:0_0",
    "roads:street:1_0",
  ]);
  expect(group.getObjectByName("buildings:walls:-1_0")).toBeDefined();
  expect(group.getObjectByName("buildings:walls:0_0")).toBeDefined();
  expect(group.getObjectByName("vegetation:trees:1_0")).toBeDefined();
  const byName = new Map(chunks.map((c) => [c.object?.name, c]));
  expect(byName.get("buildings:-1_0")).toMatchObject({ x: -2, z: 2 }); // the chunk's centre
  // (the buildings seen further off than the trees: in full near, as plain blocks out past the trees' range)
  expect(byName.get("vegetation:trees:0_0")!.range).toBeLessThan(byName.get("buildings:0_0")!.far!.range);
  expect(chunks.every((c) => Number.isFinite(c.range) && c.range > 0)).toBe(true);
});

test("each tile is drawn coarser the further away it is", async () => {
  const big: WorldManifest = { ...manifest, tileSize: 16, samples: 17, tiles: [{ tx: 0, tz: 0, file: "t" }] };
  const { group } = await loadNear(big, "world/", async (url) =>
    url.includes("backdrop") ? grid(5) : grid(17),
  );
  // the finer levels, streamed in near the tile, and the coarsest, kept for the whole game
  const tile = group.getObjectByName("tile:0_0") as unknown as {
    levels: { distance: number; object: { geometry: { getIndex(): { count: number } } } }[];
  };
  const coarse = group.getObjectByName("tile:0_0:coarse")!;
  const triangles = tile.levels.map((l) => l.object.geometry.getIndex().count / 3);
  expect(tile.levels.map((l) => l.distance)).toEqual([0, 600]);
  expect(triangles[0]).toBeGreaterThan(triangles[1]);
  expect(triangles[1]).toBeGreaterThan(coarse.userData.triangles);
});

test("the coarse ground of every tile is drawn in one go, each tile shown only where its finer ground isn't", async () => {
  const { group } = await loadNear(manifest, "world/", okFetch, undefined, { batchCoarse: true });
  // one draw for all of them (the web game's 500 tiles were 500 draws a frame), not a mesh each
  const batches: THREE.BatchedMesh[] = [];
  group.traverse((o) => (o as THREE.BatchedMesh).isBatchedMesh && batches.push(o as THREE.BatchedMesh));
  expect(batches.length).toBe(1);
  expect(batches[0].instanceCount).toBe(3);
  const coarse = group.getObjectByName("tile:1_0:coarse")!;
  expect(coarse.children.length).toBe(0); // (nothing of its own to draw)
  const id = coarse.userData.instance as number;
  coarse.visible = false;
  expect(batches[0].getVisibleAt(id)).toBe(false);
  coarse.visible = true;
  expect(batches[0].getVisibleAt(id)).toBe(true);
  // in its place: the tile's corner at its origin
  const m = new THREE.Matrix4();
  batches[0].getMatrixAt(id, m);
  expect(new THREE.Vector3().setFromMatrixPosition(m).toArray()).toEqual([4, 0, 0]);
});

test("unbatched (the native bake), each tile's coarse stand-in keeps its own mesh, in its place", async () => {
  const { group } = await loadNear(manifest, "world/", okFetch);
  let batched = 0;
  group.traverse((o) => (o as THREE.BatchedMesh).isBatchedMesh && batched++);
  expect(batched).toBe(0);
  const coarse = group.getObjectByName("tile:1_0:coarse")!;
  expect(coarse.children.length).toBe(1);
  const mesh = coarse.children[0] as THREE.Mesh;
  expect(mesh.isMesh).toBe(true);
  coarse.updateMatrixWorld(true);
  expect(new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld).toArray()).toEqual([4, 0, 0]);
});

test("the backdrop is split into pieces so what is behind the viewer is not drawn", async () => {
  const wide: WorldManifest = { ...manifest, backdrop: { file: "backdrop/height.bin", samples: 17, spacing: 50 } };
  const { group } = await loadNear(wide, "world/", async (url) =>
    url.includes("backdrop") ? grid(17) : grid(5),
  );
  const backdrop = group.getObjectByName("backdrop")!;
  expect([backdrop.position.x, backdrop.position.z]).toEqual([-400, -400]);
  expect(backdrop.children.length).toBe(64);
  const cells = backdrop.children.reduce(
    (n, c) => n + (c as unknown as { geometry: { getIndex(): { count: number } } }).geometry.getIndex().count / 6,
    0,
  );
  expect(cells).toBe(16 * 16); // every cell of the grid, once
});

test("loadWorld lists what is solid: building footprints and castle cells", async () => {
  const { roads: _noRoads, ...noPaths } = withExtras; // no path here, so the castle cell stays solid
  const { solid } = await loadNear(noPaths, "world/", extrasFetch);
  // one building (1,1)-(2,2) and one filled castle cell at grid origin (1,1), 1 m square
  expect(solid).toContainEqual([1, 1, 2, 1, 2, 2, 1, 2]);
  expect(solid).toHaveLength(2);
  const cell = solid.find((f) => f !== solid[0])!;
  expect([Math.min(...cell.filter((_, i) => i % 2 === 0)), Math.max(...cell.filter((_, i) => i % 2 === 0))]).toEqual([1, 2]);
});

test("loadWorld with no buildings or castle has nothing solid", async () => {
  const { solid } = await loadNear(manifest, "world/", okFetch);
  expect(solid).toEqual([]);
});

test("a structure with no plan is solid as surveyed: every cell a block down to the ground, paths or not", async () => {
  const gate: WorldManifest = {
    ...manifest,
    roads: { file: "roads.json" },
    structures: [{ name: "Castell", file: "structures/castle.bin", cols: 3, rows: 3, cell: 1, x: 0, z: 0 }],
  };
  const wall = new Uint16Array([0, 8000, 0, 0, 8000, 0, 0, 8000, 0]).buffer;
  const path = JSON.stringify({ roads: [{ id: "9:0", kind: "path", width: 1, points: [0.2, 1.5, 2.8, 1.5] }] });
  const { solid, solidBottoms } = await loadNear(gate, "world/", async (url) => {
    if (url.endsWith("roads.json")) return text(path);
    if (url.includes("castle")) return wall;
    return grid(5);
  });
  expect(solid.length).toBe(3);
  expect(solidBottoms).toEqual([-Infinity, -Infinity, -Infinity]);
});

test("Harlech is built to its plan: at half-metre cells, its gate passage arched (castlePlan.ts)", async () => {
  const gate: WorldManifest = {
    ...manifest,
    tileSize: 64,
    samples: 65,
    tiles: [{ tx: 0, tz: 0, file: "t" }],
    structures: [{ name: "Castell Harlech", file: "structures/castle.bin", cols: 30, rows: 12, cell: 1, x: 0, z: -4 }],
  };
  // a gatehouse 60 m high across x 0..30, z -4..8 (the plan's gate passage runs along z 4.5, x -1 to 31)
  const block = new Uint16Array(30 * 12).fill(8000).buffer;
  const { solid, solidBottoms, groundHeight } = await loadNear(gate, "world/", async (url) => (url.includes("castle") ? block : url.includes("backdrop") ? grid(5) : grid(65)));
  expect(solid.length).toBe(60 * 24); // (half-metre cells)
  const at = (x: number, z: number) => solid.findIndex((f) => f[0] <= x && x < f[2] && f[1] <= z && z < f[5]);
  const crown = solidBottoms[at(15.1, 4.6)];
  expect(crown).toBeGreaterThan(groundHeight(15, 4.6) + 3.3);
  expect(solidBottoms[at(15.1, 3.6)]).toBeGreaterThan(groundHeight(15, 3.6) + 2.5); // (towards its side: lower)
  expect(solidBottoms[at(15.1, 3.6)]).toBeLessThan(crown);
  expect(solidBottoms[at(15.1, 1)]).toBe(-Infinity); // (beside it: wall)
});

test("loadWorld hands back the roads it read, for whoever walks them", async () => {
  const { roads } = await loadNear(withExtras, "world/", extrasFetch);
  expect(roads.map((r) => r.id)).toEqual(["1:0"]);
  expect((await loadNear(manifest, "world/", okFetch)).roads).toEqual([]);
});

test("tiles are coloured by their land cover where there is one", async () => {
  const covered: WorldManifest = {
    ...manifest,
    tileSize: 4,
    samples: 5,
    cover: { classes: ["grass", "sand"], samples: 3, step: 2 },
    tiles: [{ tx: 0, tz: 0, file: "tiles/0_0/height.bin", cover: "tiles/0_0/cover.bin" }],
  };
  const { group, failed } = await loadNear(covered, "world/", async (url) =>
    url.endsWith("cover.bin") ? new Uint8Array(9).fill(1).buffer : grid(5),
  );
  expect(failed).toEqual([]);
  const tile = group.getObjectByName("tile:0_0") as unknown as {
    levels: { object: { geometry: { getAttribute(n: string): unknown }; material: { vertexColors: boolean } } }[];
  };
  expect(tile.levels[0].object.geometry.getAttribute("color")).toBeDefined();
  expect(tile.levels[0].object.material.vertexColors).toBe(true);
});

test("a missing cover file is reported and the tile is still drawn", async () => {
  const covered: WorldManifest = {
    ...manifest,
    cover: { classes: ["grass"], samples: 3, step: 2 },
    tiles: [{ tx: 0, tz: 0, file: "tiles/0_0/height.bin", cover: "tiles/0_0/cover.bin" }],
  };
  const { group, failed } = await loadNear(covered, "world/", async (url) => {
    if (url.endsWith("cover.bin")) throw new Error("HTTP 404");
    return grid(5);
  });
  expect(failed).toEqual([{ key: "cover:0_0", reason: "HTTP 404" }]);
  expect(group.getObjectByName("tile:0_0")).toBeDefined();
});

test("loadWorld draws walls, hedges and fences in chunks, and reports a bad file", async () => {
  const fenced: WorldManifest = { ...manifest, barriers: { file: "barriers.json" } };
  const bars = JSON.stringify({
    barriers: [
      { id: "1:0", kind: "wall", points: [1, 1, 3, 1] },
      { id: "2:0", kind: "hedge", points: [5, 1, 7, 1] },
    ],
  });
  const { group, chunks, failed } = await loadNear(fenced, "world/", async (url) =>
    url.endsWith("barriers.json") ? text(bars) : grid(5),
  );
  expect(failed).toEqual([]);
  expect(group.getObjectByName("barriers:wall:0_0")).toBeDefined();
  expect(group.getObjectByName("barriers:hedge:1_0")).toBeDefined();
  expect(chunks.some((c) => c.object?.name === "barriers:wall:0_0")).toBe(true);
  const bad = await loadNear(fenced, "world/", async (url) => (url.endsWith("barriers.json") ? text("{}") : grid(5)));
  expect(bad.failed.map((f) => f.key)).toEqual(["barriers"]);
});

test("loadWorld hands back the buildings it read, kinds and doors included", async () => {
  const doors = JSON.stringify({
    buildings: [{ id: 1, base: 0, top: 6, kind: "retail", door: [1.5, 2], points: [1, 1, 2, 1, 2, 2, 1, 2] }],
  });
  const { buildings } = await loadNear({ ...manifest, buildings: { file: "buildings.json" } }, "world/", async (url) =>
    url.endsWith("buildings.json") ? text(doors) : grid(5),
  );
  expect(buildings).toHaveLength(1);
  expect(buildings[0].kind).toBe("retail");
  expect(buildings[0].door).toEqual([1.5, 2]);
});

test("buildings are drawn with their windows and doors", async () => {
  const doors = JSON.stringify({
    buildings: [{ id: 1, base: 0, top: 8, kind: "house", door: [2, 3], points: [0, 0, 4, 0, 4, 3, 0, 3] }],
  });
  const { group } = await loadNear({ ...manifest, buildings: { file: "buildings.json" } }, "world/", async (url) =>
    url.endsWith("buildings.json") ? text(doors) : grid(5),
  );
  for (const part of ["glass", "trim"]) expect(group.getObjectByName(`buildings:${part}:0_0`)).toBeDefined();
  // the frames and the door share the trim mesh: both are in it
  const trim = group.getObjectByName("buildings:trim:0_0") as THREE.Mesh;
  expect(trim.geometry.attributes.color.count).toBe(trim.geometry.attributes.position.count);
});

test("nothing beyond the coarse ground is built until it's wanted", async () => {
  const world = await loadWorld(withExtras, "world/", extrasFetch);
  expect(world.group.getObjectByName("roads")!.children).toHaveLength(0);
  expect(world.chunks.length).toBeGreaterThan(0);
  expect(world.chunks.every((c) => c.object === undefined)).toBe(true);
});

// A long world: three 4 m tiles, the last 4 km away, with every tile's heights also in one coarse file
// (2 x 2 samples a tile). Detailed heights are 100 m; coarse ones 60 m, so you can tell which is used.
const streamed: WorldManifest = {
  ...manifest,
  tiles: [
    { tx: 0, tz: 0, file: "tiles/0_0/height.bin" },
    { tx: 1, tz: 0, file: "tiles/1_0/height.bin" },
    { tx: 1000, tz: 0, file: "tiles/1000_0/height.bin" },
  ],
  coarse: { file: "coarse.bin", samples: 2, stride: 4 },
};
const level = (m: number) => Math.round((m + 100) / 0.02);
const streamFetch = (asked: string[]) => async (url: string) => {
  asked.push(url);
  if (url.endsWith("coarse.bin")) return new Uint16Array(3 * 4).fill(level(60)).buffer;
  if (url.includes("backdrop")) return grid(5);
  return new Uint16Array(25).fill(level(100)).buffer;
};

test("a world with a coarse height file fetches only the detailed tiles round the start", async () => {
  const asked: string[] = [];
  const world = await loadWorld(streamed, "world/", streamFetch(asked), { x: 0, z: 0 });
  expect(world.failed).toEqual([]);
  expect(asked).toContain("world/tiles/0_0/height.bin");
  expect(asked).not.toContain("world/tiles/1000_0/height.bin");
  // near: the detailed heights; far: the coarse ones, until you go there
  expect(world.groundHeight(1, 1)).toBeCloseTo(100, 1);
  expect(world.groundHeight(4001, 1)).toBeCloseTo(60, 1);
  // every tile has its distant ground from the start
  expect(world.group.getObjectByName("tile:1000_0:coarse")).toBeDefined();
});

test("going somewhere fetches its detailed tiles, and leaving drops them back to the coarse heights", async () => {
  const asked: string[] = [];
  const world = await loadWorld(streamed, "world/", streamFetch(asked), { x: 0, z: 0 });
  world.update(4002, 2);
  await new Promise((r) => setTimeout(r, 0));
  expect(asked).toContain("world/tiles/1000_0/height.bin");
  expect(world.groundHeight(4001, 1)).toBeCloseTo(100, 1);
  // the near tiles, now 4 km behind, are dropped
  expect(world.groundHeight(1, 1)).toBeCloseTo(60, 1);
});

test("a canopy's roof is a block raised off the ground, on posts that stand on it", async () => {
  const canopy = JSON.stringify({ buildings: [{ id: 7, base: 0, top: 5, kind: "roof", points: [0, 0, 3, 0, 3, 3, 0, 3] }] });
  const { solid, solidBottoms } = await loadNear({ ...manifest, buildings: { file: "buildings.json" } }, "world/", async (url) =>
    url.endsWith("buildings.json") ? text(canopy) : grid(5),
  );
  expect(solid.length).toBe(5);
  expect(solidBottoms[0]).toBeGreaterThan(2);
  expect(solidBottoms.slice(1)).toEqual([-Infinity, -Infinity, -Infinity, -Infinity]);
});

test("an airfield with no runways is no airfield (a region without one: no fleet parked at its start)", async () => {
  const { usableAirfield } = await import("./world");
  expect(usableAirfield({ runways: [], taxiways: [], aprons: [], hangars: [] })).toBeUndefined();
  expect(usableAirfield(null)).toBeUndefined();
  const one = { runways: [{ points: [0, 0, 0, 100], width: 30 }], taxiways: [], aprons: [], hangars: [] };
  expect(usableAirfield(one)).toBe(one);
  const empty = JSON.stringify({ runways: [], taxiways: [], aprons: [], hangars: [] });
  const world = await loadNear({ ...manifest }, "world/", async (url) => (url.endsWith("airfield.json") ? text(empty) : grid(5)));
  expect(world.airfield).toBeUndefined();
});

test("a door up a slope above a lane falling away: its flight ends at the lane's edge, not out across it", async () => {
  const { doorSteps } = await import("./facades");
  // the ground falling away from the house (z 0 to 8) down to the lane in front (z < 0)
  const slope = (_x: number, z: number) => 0.375 * z;
  const house = { id: 1, base: 0, top: 9, kind: "house", door: [5, 0] as [number, number], points: [0, 0, 10, 0, 10, 8, 0, 8] };
  const lane = { id: "9:0", kind: "residential", width: 5, points: [-20, -6.5, 30, -6.5] };
  const { roadRoom } = await import("./roadRoom");
  const { floorForDoor } = await import("./world");
  const placed = floorForDoor([lane], slope)(house);
  // the lane's edge 4 m in front of the door, 1.5 m below it: the flight (as the world lays it, stopping at the kerb)
  // ends there, its last step no more than a step off the ground
  const kerb = roadRoom([lane], 1, "every way");
  const steps = doorSteps(placed, slope, (x, z) => kerb(x, z).room === 0);
  const reach = roadRoom([lane], 10)(5, 0).room;
  expect(reach).toBeCloseTo(4, 6);
  expect(steps.length * 0.28).toBeLessThanOrEqual(reach + 1e-6);
  const last = steps[steps.length - 1];
  expect(last.top - slope(5, Math.min(...last.points.filter((_, i) => i % 2 === 1)))).toBeLessThanOrEqual(0.45);
});

test("a flight of steps stops at a footway too, and a door with a footway at it is level with it", async () => {
  const { doorSteps } = await import("./facades");
  const { floorForDoor } = await import("./world");
  const slope = (_x: number, z: number) => 0.375 * z;
  const house: import("./buildings").Building = { id: 1, base: 0, top: 9, kind: "house", door: [5, 0], points: [0, 0, 10, 0, 10, 8, 0, 8] };
  // a pavement along the front, its edge 0.5 m out (z -0.5)
  const pavement = { id: "8:0", kind: "footway", width: 2, points: [-20, -1.5, 30, -1.5] };
  const placed = floorForDoor([pavement], slope)(house);
  expect(placed.floor!).toBeLessThanOrEqual(slope(5, -0.5) + 0.2 + 1e-6); // (one tread fits: no more than a riser above the pavement's edge)
  expect(doorSteps(placed, slope).length).toBeLessThanOrEqual(2);
});

test("a door's height comes from the room straight out in front of it, not from a way off to its side", async () => {
  const { floorForDoor } = await import("./world");
  const slope = (_x: number, z: number) => 0.375 * z;
  const house: import("./buildings").Building = { id: 1, base: 0, top: 9, kind: "house", door: [5, 0], points: [0, 0, 10, 0, 10, 8, 0, 8] };
  // a footpath 2.3 m to the side of the door (x 2.7 to the edge), running out past the front: clear of the flight
  const beside = { id: "7:0", kind: "footway", width: 1, points: [2.2, -10, 2.2, 0] };
  expect(floorForDoor([beside], slope)(house).floor!).toBeCloseTo(floorForDoor([], slope)(house).floor!, 6);
  // the same path across the front, 2 m out: the door's no higher than the steps in those 2 m (7 treads)
  const across = { id: "7:0", kind: "footway", width: 1, points: [-10, -2.5, 20, -2.5] };
  expect(floorForDoor([across], slope)(house).floor!).toBeLessThanOrEqual(slope(5, -2) + 7 * 0.2 + 1e-6);
});

test("held by sector: only the sectors near you are in the world, and they come and go as you move", async () => {
  const S = 4096;
  const sectored: WorldManifest = {
    ...manifest,
    roads: { file: "roads.json" },
    buildings: { file: "buildings.json" },
    sectors: { size: S, layers: ["roads", "buildings"], list: [[0, 0], [1, 0], [2, 0]] },
  };
  const road = (id: string, n: number, x: number) => ({ id, kind: "residential", width: 4, points: [x, 100, x + 50, 100], n });
  const house = (id: number, n: number, x: number) => ({ id, base: 0, top: 6, points: [x, 200, x + 8, 200, x + 8, 208, x, 208], n });
  const files: Record<string, string> = {
    "sectors/0_0/roads.json": JSON.stringify({ roads: [road("1:0", 0, 1000)] }),
    "sectors/1_0/roads.json": JSON.stringify({ roads: [road("2:0", 1, S + 1000)] }),
    "sectors/2_0/roads.json": JSON.stringify({ roads: [road("3:0", 2, 2 * S + 1000)] }),
    "sectors/0_0/buildings.json": JSON.stringify({ buildings: [house(10, 0, 1200)] }),
    "sectors/1_0/buildings.json": JSON.stringify({ buildings: [house(11, 1, S + 1200)] }),
    "sectors/2_0/buildings.json": JSON.stringify({ buildings: [house(12, 2, 2 * S + 1200)] }),
  };
  const fetchIt = async (url: string) => {
    const f = Object.keys(files).find((k) => url.endsWith(k));
    return f ? text(files[f]) : grid(5);
  };
  const world = await loadWorld(sectored, "world/", fetchIt, { x: 1000, z: 100 }, { sectorRadius: 500 });
  expect(world.roads.map((r) => r.id)).toEqual(["1:0"]);
  expect(world.buildings.map((b) => b.id)).toEqual([10]);
  const v0 = world.layersVersion();
  // into the next sector: it's fetched and laid out (the first still held, within a sector's width)
  // (laid out a layer at a time as you go: waited for till it's done, the game asking each frame)
  const laidOut = async (x: number, z: number, after: number) => {
    for (let i = 0; i < 200 && world.layersVersion() <= after; i++) {
      world.update(x, z);
      await new Promise((r) => setTimeout(r, 5));
    }
  };
  await laidOut(S + 1000, 100, v0);
  expect(world.layersVersion()).toBeGreaterThan(v0);
  expect(world.roads.map((r) => r.id)).toEqual(["1:0", "2:0"]);
  // on to the third: the first, now well behind, is dropped, with its chunks
  await laidOut(2 * S + 1000, 100, world.layersVersion());
  expect(world.roads.map((r) => r.id)).toEqual(["2:0", "3:0"]);
  expect(world.buildings.map((b) => b.id)).toEqual([11, 12]);
  // (the dropped sector's roads and buildings, not the ground: tiles stream by their own rule)
  expect(world.chunks.filter((c) => c.parent.name === "roads" || c.parent.name === "buildings").some((c) => c.x < S)).toBe(false);
  expect(world.chunks.filter((c) => c.parent.name === "roads").length).toBeGreaterThan(0);
});

test("a path built before the railway's platforms come is built again on them (as it is if they came first)", async () => {
  // a footway along x on tile 0, built on the ground; then a platform laid under it: the path is lifted onto it
  const footway = JSON.stringify({ roads: [{ id: "5:0", kind: "footway", width: 2, points: [0.5, 2, 3.5, 2] }] });
  const fetchIt = async (url: string) => (url.endsWith("roads.json") ? text(footway) : grid(5));
  const world = await loadNear({ ...manifest, roads: { file: "roads.json" } }, "world/", fetchIt);
  const top = () => {
    let y = -Infinity;
    world.group.traverse((o) => {
      if (/^roads:/.test(o.name) && (o as THREE.Mesh).isMesh) {
        o.updateMatrixWorld(true);
        const p = (o as THREE.Mesh).geometry.getAttribute("position");
        for (let i = 0; i < p.count; i++) y = Math.max(y, new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).y);
      }
    });
    return y;
  };
  const before = top();
  world.setPlatforms([[0, 2, 4, 2]], [3]);
  streamChunks(world.chunks, 0, 0, 1, Infinity);
  expect(top()).toBeGreaterThan(before + 0.5);
});

test("indoors, the ground inside the room (above its floor, within its walls) is cut away, and back on leaving", async () => {
  const world = await loadNear(manifest, "world/", okFetch);
  const mats = new Set<THREE.Material>();
  world.group.traverse((o) => {
    if (/^tile:/.test(o.name) || /^tile:/.test(o.parent?.name ?? "")) (o as THREE.Mesh).material && mats.add((o as THREE.Mesh).material as THREE.Material);
  });
  expect(mats.size).toBeGreaterThan(0);
  // a room 4 m by 2 m, turned 30 degrees, its floor at 3 m
  const a = Math.PI / 6, c = Math.cos(a), s = Math.sin(a);
  const corner = (u: number, v: number) => [u * c - v * s, u * s + v * c];
  world.setGroundCut({ points: [...corner(0, 0), ...corner(4, 0), ...corner(4, 2), ...corner(0, 2)], floor: 3 });
  const clipped = (x: number, y: number, z: number) => {
    const m = [...mats][0];
    const p = new THREE.Vector3(x, y, z);
    return m.clipIntersection === true && (m.clippingPlanes ?? []).length === 5 && m.clippingPlanes!.every((pl) => pl.distanceToPoint(p) < 0);
  };
  const [mx, mz] = corner(2, 1);
  expect(clipped(mx, 4, mz)).toBe(true); // in the room, above its floor
  expect(clipped(mx, 2, mz)).toBe(false); // under its floor
  const [ox, oz] = corner(2, 3);
  expect(clipped(ox, 4, oz)).toBe(false); // outside its walls
  for (const m of mats) expect(m.clippingPlanes).toEqual(mats.values().next().value!.clippingPlanes);
  world.setGroundCut(undefined);
  for (const m of mats) expect(m.clippingPlanes ?? []).toEqual([]);
});

test("a door's floor from a kerb already made (the layout's, shared with the doors' steps) is as from the roads", async () => {
  const { floorForDoor } = await import("./world");
  const { roadRoom } = await import("./roadRoom");
  const slope = (_x: number, z: number) => 0.375 * z;
  const house: import("./buildings").Building = { id: 1, base: 0, top: 9, kind: "house", door: [5, 0], points: [0, 0, 10, 0, 10, 8, 0, 8] };
  const across = { id: "7:0", kind: "footway", width: 1, points: [-10, -2.5, 20, -2.5] };
  const kerb = roadRoom([across], 1, "every way");
  expect(floorForDoor([], slope, kerb)(house).floor!, "the kerb given is the one used").toBeCloseTo(floorForDoor([across], slope)(house).floor!, 6);
});

test("a building a region's landmark replaces isn't drawn as a block (the landmark is drawn instead)", async () => {
  const { withoutReplaced } = await import("./world");
  const list = [{ id: 1 }, { id: 233818601 }, { id: 3 }];
  expect(withoutReplaced(list, [233818601]).map((b) => b.id)).toEqual([1, 3]);
  expect(withoutReplaced(list, []).length).toBe(3);
});

test("certified sea skips network requests, old sea uses two triangles, one rock preserves detail", async () => {
  const seen: string[] = [];
  const tiles = manifest.tiles.map((t, i) => i ? t : { ...t, flatBed: -3 });
  const world = await loadNear({ ...manifest, tiles }, "world/", async url => {
    seen.push(url);
    const h = new Uint16Array(25).fill(4850);
    if (url.endsWith("1_0/height.bin")) h[12] = 5300;
    return h.buffer;
  });
  expect(seen).not.toContain("world/tiles/-1_0/height.bin");
  for (const key of ["-1_0", "0_0"]) {
    const lod = world.group.getObjectByName("tile:" + key) as THREE.LOD;
    expect(lod.levels).toHaveLength(1);
    expect((lod.levels[0].object as THREE.Mesh).geometry.index!.count).toBe(6);
  }
  expect(world.groundHeight(-2, 2)).toBe(-3);
  expect(world.groundHeight(6, 2)).toBeCloseTo(6);
});

test("a door's floor is the same found by strides as by creeping out to the kerb 5 cm at a time", async () => {
  const { floorForDoor } = await import("./world");
  const { roadRoom } = await import("./roadRoom");
  const { doorsOf, MAX_STEPS, STEP_RISE, STEP_TREAD } = await import("./facades");
  const { buildingOnFloor } = await import("./storeys");
  let seed = 7;
  const rnd = (lo: number, hi: number) => lo + ((seed = (seed * 16807) % 2147483647) / 2147483647) * (hi - lo);
  const slope = (x: number, z: number) => 0.31 * z + 0.12 * x;
  let met = 0;
  for (let k = 0; k < 400; k++) {
    const house: import("./buildings").Building = { id: k, base: slope(0, 0), top: 9, kind: "house", door: [rnd(1, 9), 0], points: [0, 0, 10, 0, 10, 8, 0, 8] };
    const roads = [0, 1].map((n) => ({ id: `${n}:0`, kind: n ? "footway" : "residential", width: rnd(1, 6), points: [rnd(-20, 4), rnd(-12, 1), rnd(5, 30), rnd(-12, 1)] }));
    const kerb = roadRoom(roads, 1, "every way");
    const { x, z, ux, uz, nx, nz, w } = doorsOf(house, slope).door!;
    const on = (o: number) => [-(w + 0.4) / 2, 0, (w + 0.4) / 2].some((a) => kerb(x + ux * a + nx * o, z + uz * a + nz * o).room === 0);
    const reach = MAX_STEPS * STEP_TREAD + STEP_TREAD;
    let room = 0;
    while (room < reach && !on(room + 0.05)) room += 0.05;
    const at = (o: number) => slope(x + nx * o, z + nz * o);
    const top = Math.min(at(room), at(room + STEP_TREAD)) + Math.floor(room / STEP_TREAD + 1e-9) * STEP_RISE;
    if (room < reach) met++;
    expect(floorForDoor(roads, slope)(house).floor).toBe((room >= reach ? buildingOnFloor(house, slope) : buildingOnFloor(house, slope, () => top)).floor);
  }
  expect(met).toBeGreaterThan(100); // (roads that were in the way, not all clear of the door)
});
