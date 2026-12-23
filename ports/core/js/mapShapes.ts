/** Writes the map in shapes (mapVector.ts) into a baked world: map-shapes.bin, every cell deflated, and
 * map-shapes.json, where each lies in it. From the region's own files, so it can be added to a world baked already. */
import { closeSync, existsSync, openSync, readFileSync, readSync, writeFileSync, writeSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { parseManifest } from "../../../src/world/manifest";
import { hasRailway, parseRailway } from "../../../src/world/railway";
import { type MapWorld, mapCells } from "./mapVector";

/** Close in (every house and path), and far out (the roads for cars, and the ground built up): a cell's metres across,
 * how far apart its ground is looked at, and the widest map drawn from them. */
const LEVELS = [
  { cell: 1024, step: 8, detail: true, to: 8000 },
  { cell: 8192, step: 32, detail: false, to: 45000 },
];

export function writeMapShapes(dir: string, out: string, seaLevel: number): void {
  const json = (f: string) => (existsSync(dir + f) ? JSON.parse(readFileSync(dir + f, "utf8")) : undefined);
  const manifest = parseManifest(json("manifest.json"));
  const { coarse } = manifest;
  if (!coarse) return console.log("map: no coarse ground, so none in shapes");
  const heights = openSync(dir + coarse.file, "r"), covers = coarse.cover && openSync(dir + coarse.cover.file, "r");
  // a tile's ground, the last one read kept (they're asked for tile by tile)
  let held = -1;
  const h = new Uint16Array(coarse.samples ** 2), c = new Uint8Array((coarse.cover?.samples ?? 0) ** 2);
  const tile = (i: number) => {
    if (i === held) return;
    held = i;
    readSync(heights, h, 0, h.byteLength, i * h.byteLength);
    if (covers !== undefined) readSync(covers, c, 0, c.byteLength, i * c.byteLength);
  };
  const { offset, scale } = manifest.height;
  const coverStep = manifest.tileSize / ((coarse.cover?.samples ?? 2) - 1);
  const classes = manifest.cover?.classes ?? [];
  const rail = json("railway.json");
  const world: MapWorld = {
    tileSize: manifest.tileSize,
    tiles: manifest.tiles,
    roads: json("roads.json")?.roads ?? [],
    buildings: json("buildings.json")?.buildings ?? [],
    water: json("water.json")?.water ?? [],
    airfield: json("airfield.json"),
    rail: hasRailway(rail) ? parseRailway(rail).points : undefined,
    seaLevel,
    height: (i, x, z) => (tile(i), offset + scale * h[(z / coarse.stride) * coarse.samples + x / coarse.stride]),
    cover: (i, x, z) => (tile(i), coarse.cover ? c[(z / coverStep) * coarse.cover.samples + x / coverStep] : -1),
    woods: classes.indexOf("woodland"),
    sand: classes.indexOf("sand"),
  };
  const file = openSync(out + "map-shapes.bin", "w");
  let at = 0;
  const levels = LEVELS.map(({ cell, step, detail, to }) => {
    const cells: number[][] = [];
    for (const { cx, cz, bytes } of mapCells(world, { cell, step, detail })) {
      const z = deflateSync(bytes, { level: 6 });
      writeSync(file, z);
      cells.push([cx, cz, at, z.length, bytes.length]);
      at += z.length;
    }
    return { cell, to, cells };
  });
  closeSync(file);
  closeSync(heights);
  if (covers !== undefined) closeSync(covers);
  writeFileSync(out + "map-shapes.json", JSON.stringify({ file: "map-shapes.bin", levels }));
  console.log(`map: ${levels.map((l) => `${l.cells.length} cells of ${l.cell} m`).join(", ")} in shapes, ${(at / 1048576).toFixed(1)} MB`);
}
