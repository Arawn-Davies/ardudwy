import type { Origin } from "./coords";
import type { Sector } from "./sectors";

export type HeightEncoding = { scale: number; offset: number };
export type TileEntry = { tx: number; tz: number; file: string; flatBed?: number; cover?: string };
export type StructureEntry = {
  name: string;
  file: string;
  cols: number;
  rows: number;
  /** Cell size in metres. */
  cell: number;
  /** World position of the grid's north-west corner. */
  x: number;
  z: number;
};
export type PlantFile = { file: string; count: number };
export type WorldManifest = {
  version: 1;
  origin: Origin;
  tileSize: number;
  samples: number;
  height: HeightEncoding;
  tiles: TileEntry[];
  backdrop: { file: string; samples: number; spacing: number };
  attribution: string[];
  roads?: { file: string };
  buildings?: { file: string };
  water?: { file: string };
  barriers?: { file: string };
  /** Land-cover classes, and the size and spacing (in height samples) of each tile's cover grid. */
  cover?: { classes: string[]; samples: number; step: number };
  /** Every tile's heights on a coarser grid (every `stride`th sample), in one file, in tile order. */
  coarse?: {
    file: string;
    samples: number;
    stride: number;
    /** Their land cover, coarser still (every other coarse sample), in one file, in tile order. */
    cover?: { file: string; samples: number };
  };
  /** The ground at 16 m (17 x 17 a tile, in tile order) for the whole region: what's drawn beyond the held sectors,
   * whose tiles' 4 m ground comes with them (each sector's coarse.bin, its tiles in its tiles.json). */
  far?: {
    file: string;
    samples: number;
    cover?: { file: string; samples: number };
    /** On a map of several worlds (joinedFiles.ts), each one's own: its `count` tiles from tile `from`, within
     * these world metres. */
    parts?: { file: string; cover?: string; from: number; count: number; x0: number; z0: number; x1: number; z1: number }[];
  };
  vegetation?: { trees: PlantFile; bushes: PlantFile };
  /** The world cut into sectors (`size` metres square): each listed one's files under sectors/<sx>_<sz>/, for the
   * layers named (pipeline sectors.py). */
  sectors?: { size: number; layers: string[]; list: Sector[] };
  structures: StructureEntry[];
  /** The other worlds' distant ground, on a map of several: each round its own middle (x, z); `part`, its world's
   * place among far.parts. */
  backdrops?: { file: string; samples: number; spacing: number; x: number; z: number; part: number }[];
};

type Rec = Record<string, unknown>;

function obj(v: unknown, path: string): Rec {
  if (typeof v !== "object" || v === null || Array.isArray(v)) {
    throw new Error(`manifest: ${path} must be an object`);
  }
  return v as Rec;
}

function num(parent: Rec, key: string, path: string): number {
  const v = parent[key];
  if (typeof v !== "number" || !Number.isFinite(v)) {
    throw new Error(`manifest: ${path}.${key} must be a number`);
  }
  return v;
}

function str(parent: Rec, key: string, path: string): string {
  const v = parent[key];
  if (typeof v !== "string" || v === "") {
    throw new Error(`manifest: ${path}.${key} must be a non-empty string`);
  }
  return v;
}

function arr(parent: Rec, key: string): unknown[] {
  const v = parent[key];
  if (!Array.isArray(v)) throw new Error(`manifest: ${key} must be an array`);
  return v;
}

export function parseManifest(json: unknown): WorldManifest {
  const m = obj(json, "manifest");
  if (m.version !== 1) throw new Error(`manifest: unsupported version ${String(m.version)}`);
  const origin = obj(m.origin, "origin");
  const height = obj(m.height, "height");
  const backdrop = obj(m.backdrop, "backdrop");
  const roads = m.roads === undefined ? undefined : { file: str(obj(m.roads, "roads"), "file", "roads") };
  const buildings =
    m.buildings === undefined ? undefined : { file: str(obj(m.buildings, "buildings"), "file", "buildings") };
  const barriers =
    m.barriers === undefined ? undefined : { file: str(obj(m.barriers, "barriers"), "file", "barriers") };
  const coverBlock = m.cover === undefined ? undefined : obj(m.cover, "cover");
  const cover = coverBlock
    ? {
        classes: arr(coverBlock, "classes").map((c) => String(c)),
        samples: num(coverBlock, "samples", "cover"),
        step: num(coverBlock, "step", "cover"),
      }
    : undefined;
  const water = m.water === undefined ? undefined : { file: str(obj(m.water, "water"), "file", "water") };
  const coarseBlock = m.coarse === undefined ? undefined : obj(m.coarse, "coarse");
  const coarse = coarseBlock
    ? {
        file: str(coarseBlock, "file", "coarse"),
        samples: num(coarseBlock, "samples", "coarse"),
        stride: num(coarseBlock, "stride", "coarse"),
        ...(coarseBlock.cover === undefined
          ? {}
          : { cover: { file: str(obj(coarseBlock.cover, "coarse.cover"), "file", "coarse.cover"), samples: num(obj(coarseBlock.cover, "coarse.cover"), "samples", "coarse.cover") } }),
      }
    : undefined;
  const plantFile = (parent: Rec, key: string): PlantFile => {
    const o = obj(parent[key], `vegetation.${key}`);
    return { file: str(o, "file", `vegetation.${key}`), count: num(o, "count", `vegetation.${key}`) };
  };
  const veg = m.vegetation === undefined ? undefined : obj(m.vegetation, "vegetation");
  const farBlock = m.far === undefined ? undefined : obj(m.far, "far");
  const far = farBlock
    ? {
        file: str(farBlock, "file", "far"),
        samples: num(farBlock, "samples", "far"),
        ...(farBlock.cover === undefined
          ? {}
          : { cover: { file: str(obj(farBlock.cover, "far.cover"), "file", "far.cover"), samples: num(obj(farBlock.cover, "far.cover"), "samples", "far.cover") } }),
      }
    : undefined;
  const sec = m.sectors === undefined ? undefined : obj(m.sectors, "sectors");
  const sectors = sec
    ? {
        size: num(sec, "size", "sectors"),
        layers: arr(sec, "layers").map((l) => String(l)),
        list: arr(sec, "list").map((e, i) => {
          if (!Array.isArray(e) || e.length !== 2 || !e.every((v) => Number.isInteger(v))) throw new Error(`sectors.list[${i}] must be [sx, sz]`);
          return [e[0], e[1]] as [number, number];
        }),
      }
    : undefined;
  const vegetation = veg ? { trees: plantFile(veg, "trees"), bushes: plantFile(veg, "bushes") } : undefined;
  const structures = (m.structures === undefined ? [] : arr(m, "structures")).map((s, i) => {
    const path = `structures[${i}]`;
    const o = obj(s, path);
    return {
      name: str(o, "name", path),
      file: str(o, "file", path),
      cols: num(o, "cols", path),
      rows: num(o, "rows", path),
      cell: num(o, "cell", path),
      x: num(o, "x", path),
      z: num(o, "z", path),
    };
  });
  return {
    version: 1,
    origin: { e: num(origin, "e", "origin"), n: num(origin, "n", "origin") },
    tileSize: num(m, "tileSize", "manifest"),
    samples: num(m, "samples", "manifest"),
    height: { scale: num(height, "scale", "height"), offset: num(height, "offset", "height") },
    tiles: arr(m, "tiles").map((t, i) => {
      const path = `tiles[${i}]`;
      const tile = obj(t, path);
      const entry: TileEntry = { tx: num(tile, "tx", path), tz: num(tile, "tz", path), file: str(tile, "file", path) };
      if (tile.flatBed !== undefined) entry.flatBed = num(tile, "flatBed", path);
      if (tile.cover !== undefined) entry.cover = str(tile, "cover", path);
      return entry;
    }),
    backdrop: {
      file: str(backdrop, "file", "backdrop"),
      samples: num(backdrop, "samples", "backdrop"),
      spacing: num(backdrop, "spacing", "backdrop"),
    },
    attribution: arr(m, "attribution").map((a) => String(a)),
    ...(roads ? { roads } : {}),
    ...(buildings ? { buildings } : {}),
    ...(water ? { water } : {}),
    ...(cover ? { cover } : {}),
    ...(coarse ? { coarse } : {}),
    ...(far ? { far } : {}),
    ...(barriers ? { barriers } : {}),
    ...(vegetation ? { vegetation } : {}),
    ...(sectors ? { sectors } : {}),
    structures,
  };
}

export async function loadManifest(baseUrl: string): Promise<WorldManifest> {
  const res = await fetch(`${baseUrl}manifest.json`);
  if (!res.ok) throw new Error(`manifest: HTTP ${res.status} for ${baseUrl}manifest.json`);
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new Error("manifest: not valid JSON (has the world been built?)");
  }
  return parseManifest(json);
}
