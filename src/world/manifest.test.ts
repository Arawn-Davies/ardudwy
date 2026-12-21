import { expect, test } from "vitest";
import { parseManifest } from "./manifest";

const good = {
  attribution: ["A", "B"],
  backdrop: { file: "backdrop/height.bin", samples: 1601, spacing: 50 },
  height: { offset: -100, scale: 0.02 },
  origin: { e: 258100, n: 331250 },
  samples: 257,
  tileSize: 256,
  tiles: [{ file: "tiles/-6_-5/height.bin", tx: -6, tz: -5 }],
  version: 1,
};

test("parseManifest accepts the pipeline format", () => {
  const m = parseManifest(JSON.parse(JSON.stringify(good)));
  expect(m.tiles[0]).toEqual({ file: "tiles/-6_-5/height.bin", tx: -6, tz: -5 });
  expect(m.height).toEqual({ offset: -100, scale: 0.02 });
  expect(m.backdrop.samples).toBe(1601);
  expect(m.attribution).toEqual(["A", "B"]);
});
test("parseManifest rejects wrong version", () =>
  expect(() => parseManifest({ ...good, version: 2 })).toThrow(/version/));
test("parseManifest rejects missing tiles", () =>
  expect(() => parseManifest({ ...good, tiles: undefined })).toThrow(/tiles/));
test("parseManifest rejects a tile without a file", () =>
  expect(() => parseManifest({ ...good, tiles: [{ tx: 0, tz: 0 }] })).toThrow(/tiles\[0\]\.file/));
test("parseManifest rejects non-objects", () =>
  expect(() => parseManifest("<html>not found</html>")).toThrow(/manifest/));
test("parseManifest rejects a non-numeric height scale", () =>
  expect(() => parseManifest({ ...good, height: { offset: -100, scale: "x" } })).toThrow(
    /height\.scale/,
  ));

test("parseManifest reads optional roads and structures", () => {
  const m = parseManifest({
    ...good,
    roads: { file: "roads.json" },
    buildings: { file: "buildings.json" },
    water: { file: "water.json" },
    vegetation: {
      trees: { file: "vegetation/trees.bin", count: 12 },
      bushes: { file: "vegetation/bushes.bin", count: 0 },
    },
    structures: [
      { name: "Castell Harlech", file: "structures/castle.bin", cols: 71, rows: 82, cell: 1, x: -37, z: -37 },
    ],
  });
  expect(m.roads).toEqual({ file: "roads.json" });
  expect(m.buildings).toEqual({ file: "buildings.json" });
  expect(m.water).toEqual({ file: "water.json" });
  expect(m.vegetation!.trees).toEqual({ file: "vegetation/trees.bin", count: 12 });
  expect(m.structures[0]).toEqual({
    name: "Castell Harlech", file: "structures/castle.bin", cols: 71, rows: 82, cell: 1, x: -37, z: -37,
  });
});
test("parseManifest defaults to no roads and no structures", () => {
  const m = parseManifest(good);
  expect(m.roads).toBeUndefined();
  expect(m.buildings).toBeUndefined();
  expect(m.structures).toEqual([]);
});
test("parseManifest rejects a structure without a size", () =>
  expect(() => parseManifest({ ...good, structures: [{ name: "x", file: "f", cell: 1, x: 0, z: 0 }] })).toThrow(
    /structures\[0\]\.cols/,
  ));

test("parseManifest reads the land cover block and each tile's cover file", () => {
  const m = parseManifest({
    ...good,
    cover: { classes: ["grass", "sand"], samples: 129, step: 2 },
    tiles: [{ file: "tiles/-6_-5/height.bin", cover: "tiles/-6_-5/cover.bin", tx: -6, tz: -5 }],
  });
  expect(m.cover).toEqual({ classes: ["grass", "sand"], samples: 129, step: 2 });
  expect(m.tiles[0].cover).toBe("tiles/-6_-5/cover.bin");
  expect(parseManifest(good).cover).toBeUndefined();
  expect(parseManifest(good).tiles[0].cover).toBeUndefined();
});

test("parseManifest reads the optional barriers file", () => {
  expect(parseManifest({ ...good, barriers: { file: "barriers.json" } }).barriers).toEqual({ file: "barriers.json" });
  expect(parseManifest(good).barriers).toBeUndefined();
});

test("parseManifest keeps the far level (its file, samples and cover), and rejects one without samples", () => {
  const far = { file: "far.bin", samples: 17, cover: { file: "far_cover.bin", samples: 17 } };
  expect(parseManifest({ ...good, far }).far).toEqual(far);
  expect(parseManifest({ ...good, far: { file: "far.bin", samples: 17 } }).far).toEqual({ file: "far.bin", samples: 17 });
  expect(parseManifest(good).far).toBeUndefined();
  expect(() => parseManifest({ ...good, far: { file: "far.bin" } })).toThrow(/far/);
});
