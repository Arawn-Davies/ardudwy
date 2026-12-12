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
