/**
 * Bake the web game's world for the native ports, so the Switch never builds it: the web loader
 * (src/world/world.ts) runs here in Node, as it is, every chunk it would ever stream is built once, and
 * every mesh is written to a pack with the rule for when it's drawn. A port then only reads and draws.
 *
 *   npx vite build --config ports/core/js/bake.config.ts && node ports/build/bake.mjs public/ OUT/
 *
 * OUT/pack.bin    the meshes' blocks, each deflated (zlib), one after another (layout in packMesh)
 * OUT/pack.json   the units (what's always there, each chunk, each tile's stand-ins), small; their meshes in
 * OUT/pack-meta.bin (a JSON array a unit, read when the unit is)
 * OUT/floor.bin   the web game's floorHeight (decks included) on a 2 m grid over every tile, u16 encoded
 */
import { packUp, paneByte, skinTable } from "../../../src/world/skins";
import "./regionArg"; // (first: the region baked, before anything reads it)
import { createHash } from "node:crypto";
import { createReadStream, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, unlinkSync, writeFileSync, writeSync, closeSync } from "node:fs";
import { createInterface } from "node:readline";
import { deflate, deflateSync } from "node:zlib";
import * as THREE from "three";
import { polyfill } from "../../../src/shared/portWorld";
import { SOLID_CHUNK, buildObstacleIndex, insideAny } from "../../../src/world/obstacles";
import { walkWalls } from "../../../src/npc/pedestrians";
import { inTowns, terrainLevels } from "./switchTerrain";
import { parseManifest } from "../../../src/world/manifest";
import { tileOrigin } from "../../../src/world/tileGrid";
import { tileExtent } from "../../../src/world/tileExtent";
import { SEA_LEVEL } from "../../../src/shared/look";
import { TRIM_RANGE, loadWorld } from "../../../src/world/world";
import { publicLand } from "../../../src/world/publicLand";
import { worldSolidParts, worldSolids } from "../../../src/world/worldSolids";
import { decksToJson } from "../../../src/world/bridges";
import { hasRailway, parseRailway, trackAt, trimRailway } from "../../../src/world/railway";
import { encodePng } from "./mapPng";
import { rasterMap } from "./mapRaster";
import { writeMapShapes } from "./mapShapes";
import { encodeSolids } from "./solidsFile";
import type { Chunk } from "../../../src/world/chunks";
import { ChunkList, free } from "../../../src/world/chunks";
import { LOOKS, type Look, lookOf } from "../../../src/world/materials";
import { region } from "../../../src/region/active";
import { makeDetail } from "../../../src/world/surfaces";
import { eryriLookTable } from "../../../src/world/applyLook";
import { WIDE, piecesByTile, tooWide } from "./pieces";
import { blockAt, blocksOf, cutToBlock, runs } from "./bakeBlocks";
import { mergeShard, type ShardOut } from "./bakeShards";

const [root, out] = [process.argv[2] ?? "public/", process.argv[3] ?? "ports/build/world/"];
/** The region's world, under the root (public/regions/<id>/). */
const WORLD = region().worldPath;
if (process.env.ARDUDWY_REGION && region().id !== process.env.ARDUDWY_REGION) throw new Error("Unknown bake region");
const FLOOR_STEP = 2; // metres

/** A deflated block of pack.bin: where it starts, its length there, and its length inflated. */
type Block = [number, number, number];
type MeshEntry = {
  name: string;
  vertices: number;
  indices: number; // 0: not indexed
  wide: boolean; // indices are u32 (else u16)
  position: Block; // u16 x3 per vertex, across `origin` + `extent`
  origin: number[];
  extent: number[];
  normal: Block; // s8 x4 per vertex
  colour?: Block; // u8 x4 per vertex (linear)
  index?: Block; // shared by every mesh with the same indices (the terrain's grids)
  instance?: Block; // f32 x16 per instance
  tint?: Block; // u8 x4 per instance (linear)
  instances: number; // 0: not instanced
  hex: number;
  glow: number;
  look: Look;
  twoSided: boolean;
  matrix: number[]; // world matrix, column-major
  lo: number[]; // bounds in the world (instances included)
  hi: number[];
  lod?: [number, number, number, number, number]; // centre x, y, z, from, to (metres): a terrain level
  near?: [number, number, number]; // x, z, range: drawn only within range (window frames and doors)
  hidden?: true; // not drawn (yet): the game shows it
};
type Unit = { kind: "always" | "chunk" | "standin"; x?: number; z?: number; range?: number; standIn?: number; key?: string; meshes: MeshEntry[] };

polyfill();
const read = (p: string): ArrayBuffer | undefined => {
  try {
    const b = readFileSync(root + p);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  } catch {
    return undefined;
  }
};
/** The whole map's files read as this block's records alone (a record a tile: cutToBlock), by their path. */
const sliced = new Map<string, () => ArrayBuffer>();
const fetchBuf = (url: string) => {
  const b = sliced.get(url)?.() ?? read(url);
  return b ? Promise.resolve(b) : Promise.reject(new Error(`missing ${url}`));
};
const settle = () => new Promise((r) => setTimeout(r, 0));

// this process's block of the map (bakeBlocks.ts), or none: the join, the whole map's own and the blocks' packs put together
const BLOCK_KEY = process.env.ARDUDWY_BAKE_BLOCK || undefined;
const JOIN = !BLOCK_KEY;

mkdirSync(out, { recursive: true });
// ERYRI's looks for the native ports (docs/eryri.md): the scans each look is drawn with when the player picks ERYRI,
// and the scans themselves, beside Classic's (textures/<set>/). ARDUDWY_BAKE_LOOKS_ONLY=1 writes these alone, into a
// world baked already, and stops.
const writeEryriLooks = () => {
  const { looks, sets } = eryriLookTable();
  mkdirSync(out + "textures", { recursive: true });
  for (const set of sets) {
    mkdirSync(`${out}textures/${set}`, { recursive: true });
    for (const map of ["color.jpg", "normal.jpg", "roughness.jpg"]) {
      const bytes = read(`textures/${set}/${map}`);
      if (bytes) writeFileSync(`${out}textures/${set}/${map}`, new Uint8Array(bytes));
      else console.log(`bake: no textures/${set}/${map} (ERYRI's ${set} draws as Classic's)`);
    }
  }
  writeFileSync(out + "looks-eryri.json", JSON.stringify(looks));
  console.log(`eryri: ${Object.keys(looks).length} looks, ${sets.length} scans`);
};
// the scans the buildings and streets are drawn in (skins.ts), in either renderer
function writeSkins() {
  for (const { set } of skinTable()) {
    mkdirSync(`${out}textures/skins/${set}`, { recursive: true });
    for (const map of ["color.jpg", "normal.jpg", "roughness.jpg"]) {
      const bytes = read(`textures/skins/${set}/${map}`);
      if (bytes) writeFileSync(`${out}textures/skins/${set}/${map}`, new Uint8Array(bytes));
      else console.log(`bake: no textures/skins/${set}/${map} (buildings draw in plain colours)`);
    }
  }
}
// what the meshes are made of (materials.ts): the table, the photographs it names, and the surface details,
// beside the world, for the native renderer to draw them as the web game does
function writeTextures() {
  mkdirSync(out + "textures", { recursive: true });
  writeFileSync(out + "looks.json", JSON.stringify(LOOKS));
  const sets = new Set(Object.values(LOOKS).flatMap((l) => (l.photo ? [l.photo.set] : [])));
  for (const set of sets) {
    mkdirSync(`${out}textures/${set}`, { recursive: true });
    for (const map of ["color.jpg", "normal.jpg", "roughness.jpg"]) {
      const bytes = read(`textures/${set}/${map}`);
      if (bytes) writeFileSync(`${out}textures/${set}/${map}`, new Uint8Array(bytes));
      else console.log(`bake: no textures/${set}/${map} (that look draws plain)`);
    }
  }
  writeSkins();
  writeEryriLooks();
  const kinds = new Set(Object.values(LOOKS).flatMap((l) => (l.detail ? [l.detail.kind] : [])));
  for (const kind of kinds) {
    const t = makeDetail(kind);
    writeFileSync(`${out}textures/detail-${kind}.rgba`, new Uint8Array((t.image.data as Uint8Array).buffer.slice(0)));
  }
}

if (process.env.ARDUDWY_BAKE_TEXTURES_ONLY === "1") {
  writeTextures();
  process.exit(0);
}
if (process.env.ARDUDWY_BAKE_LOOKS_ONLY === "1") {
  writeSkins();
  writeEryriLooks();
  process.exit(0);
}
// the map in shapes (mapShapes.ts), before the world's loaded (both together are too much memory). Not the Switch's:
// its map is the picture. ARDUDWY_BAKE_MAP_ONLY=1 writes this alone, into a world baked already, and stops.
if (process.argv[5] !== "switch" && JOIN) writeMapShapes(root + WORLD, out, SEA_LEVEL);
if (process.env.ARDUDWY_BAKE_MAP_ONLY === "1") process.exit(0);
// the blocks in parts, each under PART_LIMIT: an SD card's FAT32 (the Switch's) holds no file of 4 GB or more
const PART_LIMIT = Number(process.env.ARDUDWY_PACK_PART ?? 3.5 * 2 ** 30);
const partName = (i: number) => (JOIN ? (i === 0 ? "pack.bin" : `pack.${i}.bin`) : i === 0 ? `pack.b${BLOCK_KEY}.bin` : `pack.b${BLOCK_KEY}.${i}.bin`);
const parts: { file: string; at: number }[] = [{ file: partName(0), at: 0 }];
let pack = openSync(out + parts[0].file, "w");
let packed = 0;
let raw = 0;
const shared = new Map<string, Block>(); // identical blocks are stored once
// Each block's deflated on libuv's threads (zlib's own, as deflateSync: the same bytes), and written, and given its
// place, strictly in the order put() was called (drain): the pack is what it was deflated one at a time, on one core.
// A block's place is known once drained, so nothing reads one before (the shards' start, closing the pack).
const queue: { z: Promise<Buffer>; block: Block }[] = [];
const put = (bytes: Uint8Array): Block => {
  const key = createHash("sha1").update(bytes).digest("hex");
  const seen = shared.get(key);
  if (seen) return seen;
  const block: Block = [0, 0, bytes.length];
  const z = new Promise<Buffer>((ok, fail) => deflate(bytes, { level: 6 }, (e, b) => (e ? fail(e) : ok(b))));
  queue.push({ z, block });
  raw += bytes.length;
  shared.set(key, block);
  return block;
};
/** Write blocks out, in order, until at most `keep` are still being deflated. */
const drain = async (keep: number) => {
  while (queue.length > keep) {
    const { z: pending, block } = queue[0];
    const z = await pending;
    queue.shift();
    if (packed > parts[parts.length - 1].at && packed - parts[parts.length - 1].at + z.length > PART_LIMIT) {
      closeSync(pack);
      parts.push({ file: partName(parts.length), at: packed });
      pack = openSync(out + parts[parts.length - 1].file, "w");
    }
    writeSync(pack, z);
    block[0] = packed;
    block[1] = z.length;
    packed += z.length;
  }
};

/** A mesh's arrays, each a deflated block (see MeshEntry), and its place in the world. */
function packMesh(m: THREE.Mesh, extra: Partial<MeshEntry>): MeshEntry | undefined {
  const g = m.geometry as THREE.BufferGeometry;
  const pos = g?.getAttribute("position");
  if (!pos || pos.count === 0) return undefined;
  const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
  const n = pos.count;
  g.computeBoundingBox();
  const lo = g.boundingBox!.min, hi = g.boundingBox!.max;
  const origin = lo.toArray();
  const extent = [hi.x - lo.x, hi.y - lo.y, hi.z - lo.z];
  const p = new Uint16Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    for (let k = 0; k < 3; k++) p[i * 3 + k] = extent[k] > 0 ? Math.round(((v[k] - origin[k]) / extent[k]) * 65535) : 0;
  }
  const nor = g.getAttribute("normal");
  const q = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const v = nor ? [nor.getX(i), nor.getY(i), nor.getZ(i)] : [0, 1, 0];
    for (let k = 0; k < 3; k++) q[i * 4 + k] = Math.round(Math.max(-1, Math.min(1, v[k])) * 127);
  }
  // (what it's faced with, and its height above the ground, in the bytes to spare: skins.ts; a window's glass, where
  // each corner is in it: glass.ts)
  const skin = g.getAttribute("skin"), pane = g.getAttribute("pane");
  if (skin) for (let i = 0; i < n; i++) q[i * 4 + 3] = packUp(skin.getY(i));
  const entry: Partial<MeshEntry> = {
    position: put(new Uint8Array(p.buffer)),
    origin,
    extent,
    normal: put(new Uint8Array(q.buffer)),
  };
  const col = pane ?? (mat?.vertexColors ? g.getAttribute("color") : undefined);
  if (col) {
    const c = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[i * 4 + k] = Math.round(Math.max(0, Math.min(1, col.getComponent(i, k))) * 255);
    if (skin || pane) for (let i = 0; i < n; i++) c[i * 4 + 3] = skin ? skin.getX(i) : paneByte(pane!.getW(i));
    entry.colour = put(c);
  }
  const idx = g.getIndex();
  const wide = n > 65535;
  if (idx) {
    const a = idx.array as ArrayLike<number>;
    entry.index = put(new Uint8Array((wide ? Uint32Array.from(a) : Uint16Array.from(a)).buffer));
  }
  const inst = m as THREE.Mesh & Partial<THREE.InstancedMesh>;
  let instances = 0;
  m.updateWorldMatrix(true, false);
  const box = new THREE.Box3();
  if (inst.isInstancedMesh && inst.instanceMatrix) {
    instances = inst.count ?? 0;
    entry.instance = put(new Uint8Array((inst.instanceMatrix.array as Float32Array).slice(0, instances * 16).buffer));
    if (inst.instanceColor) {
      const t = new Uint8Array(instances * 4);
      const a = inst.instanceColor.array as Float32Array;
      for (let i = 0; i < instances; i++) for (let k = 0; k < 3; k++) t[i * 4 + k] = Math.round(Math.max(0, Math.min(1, a[i * 3 + k])) * 255);
      entry.tint = put(t);
    }
    inst.computeBoundingBox?.();
    box.copy(inst.boundingBox ?? new THREE.Box3()).applyMatrix4(m.matrixWorld);
  } else box.copy(g.boundingBox!).applyMatrix4(m.matrixWorld);
  return {
    name: m.name || m.parent?.name || "",
    vertices: n,
    indices: idx ? idx.count : 0,
    wide,
    instances,
    hex: mat?.color ? mat.color.getHex() : 0xffffff,
    look: lookOf(mat?.name), // (what it's made of: materials.ts, drawn alike natively)
    twoSided: mat?.side === THREE.DoubleSide, // (seen from either face: not culled natively)
    glow: /glass/.test(m.name) || m.userData.glow ? 1 : 0, // (window glass; captured scenery lit after dark)
    matrix: Array.from(m.matrixWorld.elements),
    lo: box.min.toArray(),
    hi: box.max.toArray(),
    ...entry,
    ...extra,
  } as MeshEntry;
}

/** For the Switch's pack (the bake's fifth argument, "switch"): where a terrain tile is packed from its second level
 * (beyond the towns: switchTerrain.ts). Undefined for the desktop's: every level everywhere. */
let coarserAt: ((x: number, z: number) => boolean) | undefined;

/** Every mesh under `o`, with the rules for when it's drawn (terrain levels, window trims). */
function walk(o: THREE.Object3D, into: MeshEntry[], at: { x: number; z: number } | undefined, lod?: MeshEntry["lod"]) {
  if ((o as THREE.LOD).isLOD) {
    const l = o as THREE.LOD;
    const c = new THREE.Vector3().setFromMatrixPosition(l.matrixWorld);
    const coarser = !!coarserAt && /^tile:-?\d+_-?\d+$/.test(l.name) && coarserAt(c.x, c.z);
    for (const [i, from, to] of terrainLevels(l.levels, coarser)) walk(l.levels[i].object, into, at, [c.x, c.y, c.z, from, to]);
    return;
  }
  if ((o as THREE.Mesh).isMesh) {
    const extra: Partial<MeshEntry> = {};
    if (lod) extra.lod = lod;
    if (/:trim:/.test(o.name) && at) extra.near = [at.x, at.z, TRIM_RANGE];
    else if (!o.visible) extra.hidden = true;
    const m = o as THREE.Mesh;
    // (the county's bridges and its water, each one mesh: in pieces, or their positions' steps were a metre: pieces.ts)
    if (/^(bridges|water)$/.test(m.name) && tooWide(m.geometry))
      for (const g of piecesByTile(m.geometry, WIDE)) {
        const piece = new THREE.Mesh(g, m.material);
        piece.name = m.name;
        piece.matrixAutoUpdate = false;
        piece.matrix.copy(m.matrixWorld);
        const e = packMesh(piece, extra);
        if (e) into.push(e);
        g.dispose();
      }
    else {
      const e = packMesh(m, extra);
      if (e) into.push(e);
    }
  }
  for (const c of o.children) walk(c, into, at, lod);
}

// the Switch's pack: the ground beyond the towns from its second level (switchTerrain.ts)
if (process.argv[5] === "switch") {
  const bytes = read(WORLD + "places.json");
  const places = bytes ? ((JSON.parse(new TextDecoder().decode(bytes)) as { places?: { kind: string; x: number; z: number }[] }).places ?? []) : [];
  const inTown = inTowns(places);
  coarserAt = (x, z) => !inTown(x, z);
  console.log(`switch: ${places.filter((p) => p.kind === "town" || p.kind === "village").length} towns and villages keep every level`);
}
const t0 = Date.now();
const whole = parseManifest(JSON.parse(readFileSync(root + WORLD + "manifest.json", "utf8")));
const blocks = blocksOf(whole.tiles);
const bakes = blockAt(blocks);
if (BLOCK_KEY && !blocks.includes(BLOCK_KEY)) throw new Error(`ARDUDWY_BAKE_BLOCK: no ${BLOCK_KEY} in this world`);
// a block's world: its own tiles and a sector round them, and nothing else, so nothing else can change what's baked
const { manifest, places } = BLOCK_KEY ? cutToBlock(whole, BLOCK_KEY) : { manifest: whole, places: [] };
if (BLOCK_KEY)
  for (const file of [whole.far?.file, whole.far?.cover?.file, whole.coarse?.file, whole.coarse?.cover?.file]) {
    if (!file) continue;
    sliced.set(WORLD + file, () => {
      const fd = openSync(root + WORLD + file, "r");
      const per = fstatSync(fd).size / whole.tiles.length;
      const all = new Uint8Array(per * places.length);
      let at = 0;
      for (const [k, n] of runs(places)) {
        readSync(fd, all, at, n * per, k * per);
        at += n * per;
      }
      closeSync(fd);
      return all.buffer;
    });
  }
const first = whole.tiles[0];
/** How many tiles each way round the one stood on have their detailed ground before anything on it is baked. */
const AROUND = 2;
/** Whether this process bakes what stands on a tile. */
const own = (tx: number, tz: number) => BLOCK_KEY !== undefined && bakes(tx, tz) === BLOCK_KEY;
const world = await loadWorld(manifest, WORLD, fetchBuf, { x: 0, z: 0 }, { farStandIns: true, standInTiles: own, fineLoad: AROUND * 1.5 * whole.tileSize });
// a layer that failed to load (the web game shows it and plays on) is a failed bake: never a world baked without
// its buildings, walls or water (a county's buildings once overflowed the stack, and baked as none)
if (world.failed.length) {
  for (const f of world.failed) console.error(`bake: the world's ${f.key} failed to load: ${f.reason}`);
  process.exit(3);
}
console.log(`loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
world.group.updateMatrixWorld(true);

// the railway: cut to the built world (as main.ts does), its bridges added so the floor carries their
// decks (the trains run on the floor), and written for the port's trains
{
  const bytes = read(WORLD + "railway.json");
  const j = bytes ? JSON.parse(new TextDecoder().decode(bytes)) : undefined;
  if (!hasRailway(j)) console.log("railway: none in this region");
  else {
    const built = new Set(whole.tiles.map((t) => `${t.tx}_${t.tz}`));
    const r = trimRailway(parseRailway(j), (x, z) => built.has(`${Math.floor(x / manifest.tileSize)}_${Math.floor(z / manifest.tileSize)}`));
    const bridges = (j as { bridges?: number[][] }).bridges ?? [];
    if (bridges.length) world.addBridges(bridges.map((points) => ({ points, width: 6 })), "rail");
    world.setRailLine(r.points); // (a footbridge or a road over the line lifted clear of the trains, as the web game's)
    world.setPlatforms(r.platforms, r.platformWidths); // (the floor on the platforms, as the web game's)
    // the line's own height (the terrain and its bridges, never a road bridge over it), every 2 m along
    const heights: number[] = [];
    for (let a = 0; a <= r.length; a += 2) {
      const p = trackAt(r, a);
      heights.push(Math.round(p.x * 10) / 10, Math.round(p.z * 10) / 10, Math.round(world.railHeight(p.x, p.z) * 100) / 100);
    }
    // (the loops and sidings as trimmed with the line, read back by parseRailway as the source has them)
    const loops = r.loops.map((l) => ({ points: l.points, ref: l.ref }));
    const sidings = r.sidings.map((s) => s.points);
    if (JOIN) writeFileSync(out + "railway-built.json", JSON.stringify({ ...j, line: r.points, stations: r.stations.map((st) => ({ ...st })), loops, sidings, heights }));
    console.log(`railway: ${r.stations.length} stations, ${(r.length / 1000).toFixed(1)} km`);
  }
}


// (the bridges, the railway's cutting and the rest laid out as the join has them, on the 4 m ground: from here a block's
// roads, walls and houses are built on the detailed ground, however far they run past the tile stood on)
if (BLOCK_KEY) world.readGround(read);

// what's there from the start: the backdrop, water, bridges... (the join's alone); then the coarse ground, each of this
// block's tiles' stand-in a unit of its own
const units: Unit[] = [];
const standIns = new Map<THREE.Object3D, number>();
for (const c of world.chunks) if (c.standIn && !standIns.has(c.standIn)) standIns.set(c.standIn, -1);
const always: Unit = { kind: "always", meshes: [] };
units.push(always);
const farGround = (o: THREE.Object3D) => /^tile:.*:far$/.test(o.name);
const ground = (o: THREE.Object3D) => standIns.has(o) || /^tile:.*:coarse$/.test(o.name);
if (JOIN) for (const child of world.group.children) if (!farGround(child) && !ground(child)) walk(child, always.meshes, undefined);

const preUnits = units.length;
await drain(0);
const preBytes = packed; // (a block's: none)
// The ground beyond the chunks, by distance (a world with a far level): each tile's 8 m stand-in within GROUND_RANGE
// of you, its 16 m one within FAR_RANGE (hidden where the 8 m one is), the backdrop beyond. Without a far level, the
// 8 m everywhere, always (an older world). The Switch's nearer, for its memory.
const GROUND_RANGE = process.argv[5] === "switch" ? 3000 : 5000;
const FAR_RANGE = process.argv[5] === "switch" ? 10000 : 20000;
const tileCentre = (name: string) => {
  const [tx, tz] = name.split(":")[1].split("_").map(Number);
  return { x: (tx + 0.5) * manifest.tileSize, z: (tz + 0.5) * manifest.tileSize };
};
const farUnits = new Map<string, number>(); // each tile's far stand-in's unit, by tile key
for (const child of world.group.children)
  if (farGround(child)) {
    const u: Unit = { kind: "standin", key: child.name, ...tileCentre(child.name), range: FAR_RANGE, meshes: [] };
    walk(child, u.meshes, undefined);
    farUnits.set(child.name.split(":")[1], units.length);
    units.push(u);
  }
for (const child of world.group.children)
  if (!farGround(child) && ground(child)) {
    const far = farUnits.get(child.name.split(":")[1]);
    const u: Unit = far === undefined ? { kind: "standin", key: child.name, meshes: [] } : { kind: "standin", key: child.name, ...tileCentre(child.name), range: GROUND_RANGE, standIn: far, meshes: [] };
    walk(child, u.meshes, undefined);
    standIns.set(child, units.length);
    units.push(u);
  }
if (farUnits.size) console.log(`ground: ${farUnits.size} tiles' 8 m within ${GROUND_RANGE} m, 16 m within ${FAR_RANGE} m`);

// the chunks whose middles are on this block's tiles
const mine = (c: { x: number; z: number }) => own(Math.floor(c.x / manifest.tileSize), Math.floor(c.z / manifest.tileSize));
const ownTiles = manifest.tiles.filter((t) => own(t.tx, t.tz));
if (BLOCK_KEY) console.log(`block ${BLOCK_KEY}: ${ownTiles.length} tiles, ${manifest.tiles.length} held`);
// every chunk, built once and freed: walk the tiles so the detailed ground near each is loaded first
// (weakly: a chunk dropped from the world, its detailed tile gone behind, is never baked again, and was kept, with
// its heights, for the rest of the bake: a county's were tens of GB)
const done = new WeakSet<Chunk>();
const doneStandIns = new Set<THREE.Object3D>(); // a tile's detailed ground, once (it's dropped and fetched again as we move)
// (in strips eight tiles deep, each walked across a column at a time: the ground read for one tile is still held for
// those beside it, where walking whole rows had dropped it by the next)
const strip = (tz: number) => Math.floor(tz / 8);
const order = [...ownTiles].sort((a, b) => strip(a.tz) - strip(b.tz) || (strip(a.tz) % 2 ? b.tx - a.tx : a.tx - b.tx) || a.tz - b.tz);
const centre = (t: { tx: number; tz: number }) => {
  const o = tileOrigin(t.tx, t.tz, manifest.tileSize);
  return { x: o.x + manifest.tileSize / 2, z: o.z + manifest.tileSize / 2 };
};
const bakeChunk = (c: Chunk) => {
  done.add(c);
  if (c.standIn) {
    if (doneStandIns.has(c.standIn)) return;
    doneStandIns.add(c.standIn);
  }
  // a chunk's far form (the buildings as plain blocks beyond their full range): a stand-in of its own, out to the far
  // range, drawn where the chunk isn't (as the ground's levels are)
  let farUnit: number | undefined;
  if (c.far) {
    const fo = c.far.build();
    c.parent.add(fo);
    fo.updateMatrixWorld(true);
    const fu: Unit = { kind: "standin", key: `far:${c.x}_${c.z}`, x: c.x, z: c.z, range: c.far.range, meshes: [] };
    walk(fo, fu.meshes, { x: c.x, z: c.z });
    farUnit = units.length;
    units.push(fu);
    c.parent.remove(fo);
    fo.traverse((n) => (n as THREE.Mesh).geometry?.dispose());
  }
  const o = c.build();
  c.parent.add(o);
  c.object = o;
  o.updateMatrixWorld(true);
  const u: Unit = { kind: "chunk", x: c.x, z: c.z, range: c.range, meshes: [] };
  if (c.standIn) u.standIn = standIns.get(c.standIn);
  else if (farUnit !== undefined) u.standIn = farUnit;
  walk(o, u.meshes, { x: c.x, z: c.z });
  units.push(u);
  free(c);
};
// the chunks within a tile and a half of (x, z), in the list's order (the order they're baked in, and so the
// pack's): through its index, not every chunk in a county twice a step for each of its 100,000 tiles
const nearTile = (x: number, z: number): Chunk[] => {
  const reach = manifest.tileSize * 1.5;
  const list = world.chunks;
  if (!(list instanceof ChunkList)) return list.filter((c) => Math.hypot(c.x - x, c.z - z) <= reach);
  return [...list.near(x, z, reach)].filter((c) => list.order.has(c) && Math.hypot(c.x - x, c.z - z) <= reach).sort((a, b) => list.order.get(a)! - list.order.get(b)!);
};
let n = 0;
// (what the process holds, by kind: the heap's objects, the buffers outside it, all resident)
const memory = () => {
  const m = process.memoryUsage();
  const g = (b: number) => (b / 1073741824).toFixed(1);
  return `; heap ${g(m.heapUsed)} GB, buffers ${g(m.arrayBuffers)} GB, external ${g(m.external)} GB, resident ${g(m.rss)} GB`;
};
// the floor, on a 2 m grid over each tile, as the tiles' heights are encoded: taken as the walk stands on each of the
// block's tiles, its detailed ground there already, into floor-b<block>.bin: the tile (i32 tx, tz) and its per x per
// u16 heights, a tile after another
const per = manifest.tileSize / FLOOR_STEP + 1;
const floorOf = (t: (typeof manifest.tiles)[number]) => {
  const o = tileOrigin(t.tx, t.tz, manifest.tileSize);
  const f = new Uint16Array(per * per);
  for (let j = 0; j < per; j++)
    for (let i = 0; i < per; i++) {
      // (the last row and column from this tile's own heights: at o + tileSize exactly they'd be the
      // neighbour's, perhaps still coarse, or the backdrop 5 m below at the edge of the detailed areas)
      const edge = manifest.tileSize - 1e-3;
      const h = world.floorHeight(o.x + Math.min(i * FLOOR_STEP, edge), o.z + Math.min(j * FLOOR_STEP, edge));
      f[j * per + i] = Math.max(0, Math.min(65535, Math.round((h - manifest.height.offset) / manifest.height.scale)));
    }
  return f;
};
const floorFile = (block: string) => out + `floor-b${block}.bin`;
const floorOut = BLOCK_KEY ? openSync(floorFile(BLOCK_KEY), "w") : -1;
let floors = 0;
const DEFLATING = 512; // blocks left deflating as the walk goes on (the threads' work in hand)
const onMap = new Set(manifest.tiles.map((t) => `${t.tx}_${t.tz}`));
const AROUND_TILES = Array.from({ length: AROUND * 2 + 1 }, (_, k) => k - AROUND);
/** Stand at (x, z) until the detailed ground of its tile and those round it is held. (All round, not only its own: a
 * road or a street laid over a tile's edge took the next one's coarse heights or its detailed ones by whether the walk
 * had been that way yet.) */
const stand = async (x: number, z: number) => {
  const tx = Math.floor(x / manifest.tileSize), tz = Math.floor(z / manifest.tileSize);
  const round = AROUND_TILES.flatMap((j) => AROUND_TILES.map((i) => [tx + i, tz + j] as const)).filter(([i, j]) => onMap.has(`${i}_${j}`));
  for (let k = 0; k < 400; k++) {
    world.update(x, z);
    await settle();
    if (round.every(([i, j]) => world.detailed(i, j)) && nearTile(x, z).every((c) => done.has(c) || !c.ready || c.ready())) break;
  }
};
const standsOn = (c: { x: number; z: number }, t: { tx: number; tz: number }) => Math.floor(c.x / manifest.tileSize) === t.tx && Math.floor(c.z / manifest.tileSize) === t.tz;
for (const t of order) {
  const { x, z } = centre(t);
  await stand(x, z);
  for (const c of nearTile(x, z)) if (standsOn(c, t) && !done.has(c) && mine(c) && (!c.ready || c.ready())) bakeChunk(c);
  // (not yet detailed here: left for the end, which waits for it)
  if (world.detailed(t.tx, t.tz)) {
    writeSync(floorOut, new Int32Array([t.tx, t.tz]));
    writeSync(floorOut, floorOf(t));
    floors++;
  }
  await drain(DEFLATING);
  if (++n % 100 === 0) console.log(`${n}/${order.length} tiles, ${units.length} units, ${(packed / 1048576).toFixed(0)} MB${memory()}`);
}
const left = world.chunks.filter((c) => !done.has(c) && mine(c));
for (const c of left) {
  await stand(c.x, c.z); // (what's just off the map: a road's end)
  if (!done.has(c)) bakeChunk(c);
}

// a block's own units (one JSON line each: a county's are hundreds of MB, never one string) and where its blocks are,
// for the join; the rest (the extras, the floor, the map...) is the join's
await drain(0);
if (BLOCK_KEY) {
  closeSync(floorOut);
  closeSync(pack);
  const fd = openSync(out + `block-${BLOCK_KEY}.units`, "w");
  for (const u of units.slice(preUnits)) writeSync(fd, JSON.stringify(u) + "\n");
  closeSync(fd);
  writeFileSync(out + `block-${BLOCK_KEY}.json`, JSON.stringify({ pre: preUnits, preBytes, parts, packed, floors }));
  console.log(`block ${BLOCK_KEY}: ${units.length - preUnits} units, ${(packed / 1048576).toFixed(0)} MB, floor of ${floors} tiles, in ${((Date.now() - t0) / 1000).toFixed(0)} s${memory()}`);
  process.exit(0);
}
const lap = (what: string) => console.log(`${what} (${((Date.now() - t0) / 1000).toFixed(0)} s in${memory()})`);

// what main.ts adds beside the world (ports/capture.sh): the railway, platforms, street lamps, doorstep
// clutter, bus stops, signs. Instanced sets split by tile, each tile's part drawn within EXTRA_RANGE;
// single things drawn within their own size, or always if they're big (the railway)
const EXTRA_RANGE = 600;
const extrasFile = process.argv[4] ?? "ports/build/extras.json";
let extras = 0;
try {
  const list = JSON.parse(readFileSync(extrasFile, "utf8")) as {
    name: string; position: string; normal: string; colour: string; index: string; matrix: number[]; hex: number; glow: number; instances?: string; tints?: string; twoSided?: number;
  }[];
  const f32 = (b: string) => (b ? new Float32Array(Uint8Array.from(Buffer.from(b, "base64")).buffer) : undefined);
  const u32 = (b: string) => (b ? new Uint32Array(Uint8Array.from(Buffer.from(b, "base64")).buffer) : undefined);
  for (const e of list) {
    // (the street lamps the port draws itself, near you, from the roads: lampPools.ts; not the capture's few)
    if (e.name === "lamps" || e.name.startsWith("lamps:")) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(f32(e.position)!, 3));
    const n = f32(e.normal);
    if (n) g.setAttribute("normal", new THREE.BufferAttribute(n, 3));
    const c = f32(e.colour);
    if (c) g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    const ix = u32(e.index);
    if (ix) g.setIndex(new THREE.BufferAttribute(ix, 1));
    const mat = new THREE.MeshStandardMaterial({ color: e.hex, vertexColors: !!c, side: e.twoSided ? THREE.DoubleSide : THREE.FrontSide });
    if (e.glow) mat.emissive.setHex(0xffffff);
    const world4 = new THREE.Matrix4().fromArray(e.matrix);
    const inst = f32(e.instances ?? "");
    if (inst) {
      const tints = f32(e.tints ?? "");
      const byTile = new Map<string, number[]>();
      const at = new THREE.Vector3();
      for (let i = 0; i < inst.length / 16; i++) {
        at.set(inst[i * 16 + 12], inst[i * 16 + 13], inst[i * 16 + 14]).applyMatrix4(world4);
        const key = `${Math.floor(at.x / manifest.tileSize)}_${Math.floor(at.z / manifest.tileSize)}`;
        (byTile.get(key) ?? byTile.set(key, []).get(key)!).push(i);
      }
      for (const [key, ids] of byTile) {
        const [tx, tz] = key.split("_").map(Number);
        const m = new THREE.InstancedMesh(g, mat, ids.length);
        m.name = e.name;
        m.userData.glow = e.glow;
        ids.forEach((i, k) => {
          m.setMatrixAt(k, new THREE.Matrix4().fromArray(inst, i * 16));
          if (tints) m.setColorAt(k, new THREE.Color(tints[i * 3], tints[i * 3 + 1], tints[i * 3 + 2]));
        });
        world4.decompose(m.position, m.quaternion, m.scale);
        m.updateMatrixWorld(true);
        const u: Unit = { kind: "chunk", x: (tx + 0.5) * manifest.tileSize, z: (tz + 0.5) * manifest.tileSize, range: EXTRA_RANGE, meshes: [] };
        const packedMesh = packMesh(m, {});
        if (packedMesh) {
          u.meshes.push(packedMesh);
          units.push(u);
        }
      }
    } else {
      const m = new THREE.Mesh(g, mat);
      m.name = e.name;
      m.userData.glow = e.glow;
      world4.decompose(m.position, m.quaternion, m.scale);
      m.updateMatrixWorld(true);
      const packedMesh = packMesh(m, {});
      if (!packedMesh) continue;
      const size = Math.max(packedMesh.hi[0] - packedMesh.lo[0], packedMesh.hi[2] - packedMesh.lo[2]);
      // (one that runs for miles, the railway, in a tile's pieces: packed as one, its u16 positions came to
      // 30 cm steps across 20 km, and its 8 cm rails to nothing)
      if (size > 2000) for (const piece of piecesByTile(g, manifest.tileSize)) {
        const pm = new THREE.Mesh(piece, mat);
        pm.name = e.name;
        pm.userData.glow = e.glow;
        world4.decompose(pm.position, pm.quaternion, pm.scale);
        pm.updateMatrixWorld(true);
        const packedPiece = packMesh(pm, {});
        if (packedPiece) always.meshes.push(packedPiece);
      }
      else
        units.push({
          kind: "chunk",
          x: (packedMesh.lo[0] + packedMesh.hi[0]) / 2,
          z: (packedMesh.lo[2] + packedMesh.hi[2]) / 2,
          range: Math.max(EXTRA_RANGE, size),
          meshes: [packedMesh],
        });
    }
    extras++;
  }
} catch (e) {
  if (existsSync(extrasFile)) throw e;
  console.log(`extras: none (${extrasFile}: ${(e as Error).message}); run ports/capture.sh for the railway, lamps and the rest`);
}
if (extras) console.log(`extras: ${extras} from ${extrasFile}`);
await drain(0);
closeSync(pack);

// the floor: each block's, as its walk took it (once its .json is there, written last), then the tiles none did, their
// detailed ground waited for here
const floor = new Uint16Array(manifest.tiles.length * per * per);
const floored = new Uint8Array(manifest.tiles.length);
{
  const place = new Map(manifest.tiles.map((t, k) => [`${t.tx}_${t.tz}`, k] as const));
  for (const block of blocks) {
    while (!existsSync(out + `block-${block}.json`)) await new Promise((r) => setTimeout(r, 500));
    const fd = openSync(floorFile(block), "r");
    const rec = new Uint8Array(8 + per * per * 2);
    while (readSync(fd, rec, 0, rec.length, null) === rec.length) {
      const [tx, tz] = new Int32Array(rec.buffer, 0, 2);
      const at = place.get(`${tx}_${tz}`);
      if (at === undefined) throw new Error(`bake: block ${block} has the floor of a tile that isn't in this world (${tx}, ${tz})`);
      floor.set(new Uint16Array(rec.buffer, 8, per * per), at * per * per);
      floored[at] = 1;
    }
    closeSync(fd);
    unlinkSync(floorFile(block));
  }
}
let late = 0;
for (const [k, t] of manifest.tiles.entries()) {
  if (floored[k]) continue;
  late++;
  const o = tileOrigin(t.tx, t.tz, manifest.tileSize);
  // the tile's detailed heights first (read straight away, most tiles gave the coarse 4 m ones: the Switch
  // walked on a different ground from the one it drew, and rooms' doors sat up to 2.4 m off the outside's)
  for (let tries = 0; tries < 420; tries++) {
    world.update(o.x + manifest.tileSize / 2, o.z + manifest.tileSize / 2);
    if (world.detailed(t.tx, t.tz)) break;
    await (tries < 20 ? settle() : new Promise((r) => setTimeout(r, 5))); // (a read from disk: up to ~2 s)
  }
  floor.set(floorOf(t), k * per * per);
}
// (in pieces: one write takes at most 2 GB, and a county's floor is 4.6)
{
  const fd = openSync(out + "floor.bin", "w");
  const bytes = new Uint8Array(floor.buffer);
  for (let at = 0; at < bytes.length; at += 1 << 30) writeSync(fd, bytes, at, Math.min(1 << 30, bytes.length - at));
  closeSync(fd);
}
console.log(`floor: ${manifest.tiles.length - late} tiles from the walks, ${late} after`);

// everything solid (buildings, walls, fences, hedges, trunks, lampposts): a u32 count, then each
// footprint as a u32 number of values and that many f32 x, z pairs
{
  const solids = worldSolids(world, manifest.tileSize);
  // (and at the end, how many of them come first as the buildings and the castle: world.solid, for the walk
  // network to keep its paths out of; a reader that doesn't know it stops before it)
  // (then the tops of those buildings and the castle's cells, f32 each: what an aircraft flies into)
  // (then where those blocks' masonry starts, for the few that don't start at the ground: a u32 count, then a
  // u32 index and an f32 bottom each: the castle's passages, walked under their lintels)
  const fenced = worldSolidParts(world, manifest.tileSize).fences.length;
  const buf = encodeSolids(solids, world.solid.length, fenced, world.solidTops, world.solidBottoms);
  writeFileSync(out + "solids.bin", new Uint8Array(buf));
  // the decks, exactly (the bridges, the platforms): the floor grid's 2 m can't hold a footbridge 1.5 m wide
  writeFileSync(out + "decks.json", JSON.stringify(decksToJson(world.decks())));
  console.log(`solids: ${solids.length} footprints, ${(buf.byteLength / 1048576).toFixed(1)} MB`);
}

// the map, as the web game's corner map draws it (land, water, roads, buildings, the railway): RGB,
// deflated, with where it lies in map.json
{
  const span = tileExtent(manifest.tiles); // (not Math.min(...): a whole region's tiles overflow the stack)
  const railBytes = read(WORLD + "railway.json");
  const railJson = railBytes ? JSON.parse(new TextDecoder().decode(railBytes)) : undefined;
  const rail = hasRailway(railJson) ? parseRailway(railJson) : undefined; // (none in a region without a railway)
  const tilesHeld = new Set(manifest.tiles.map((t) => `${t.tx},${t.tz}`));
  const map = rasterMap({
    extent: {
      x0: span.tx0 * manifest.tileSize,
      z0: span.tz0 * manifest.tileSize,
      x1: (span.tx1 + 1) * manifest.tileSize,
      z1: (span.tz1 + 1) * manifest.tileSize,
    },
    roads: world.roads,
    buildings: world.buildings,
    water: world.water,
    airfield: world.airfield,
    lines: rail ? [{ points: rail.points, colour: "#2a2a2a", width: 3 }] : [],
    // (the sea: below its level; past the tiles nothing's known, sea only where it joins the sea: seaMap.ts)
    ground: (x, z) => (tilesHeld.has(`${Math.floor(x / manifest.tileSize)},${Math.floor(z / manifest.tileSize)}`) ? world.groundHeight(x, z) : undefined),
    seaLevel: SEA_LEVEL,
  });
  writeFileSync(out + "map.bin", deflateSync(map.image, { level: 6 }));
  writeFileSync(out + "map.json", JSON.stringify({ file: "map.bin", width: map.width, height: map.height, scale: map.scale, x0: map.x0, z0: map.z0 }));
  console.log(`map: ${map.width} x ${map.height} at ${map.scale.toFixed(3)} px/m`);
  // and the same picture for the web game (src/ui/minimap.ts loads it): the whole region, where the web game only
  // ever holds the part round you (the Switch's pack is of the same region: written once, by the default bake)
  if (process.argv[5] !== "switch") writeFileSync(process.env.ARDUDWY_MAP_PNG ?? root + WORLD + "map.png", encodePng(map.image, map.width, map.height));
}

// the roads walkers and traffic keep to (not the reservoir's land, nor the airfield's airside)
const publicRoads = publicLand(world).publicRoads;
writeFileSync(out + "roads-public.json", JSON.stringify(publicRoads));

// the buildings as the world has them (each measured up from its floor, storeys.ts buildingOnFloor): the ports'
// rooms and doors from the same heights as the walls they're drawn inside
writeFileSync(out + "buildings.json", JSON.stringify({ buildings: world.buildings.map((b) => ({ id: b.id, kind: b.kind, name: b.name, base: b.base, top: b.top, floor: b.floor, ridge: b.ridge, points: b.points, door: b.door })) }));

// The same, by sector of the map (the world's sectors: pipeline sectors.py), for the ports to hold only the sectors
// near you: sectors/<sx>_<sz>/ the solids (by each one's middle, in the same order: the buildings and the castle,
// the fences, the rest), the decks (by each segment's middle), the public roads (each whole in every sector it
// touches), the buildings (by their middle), and the 2 m floor of the sector's tiles; sectors.json lists them.
if (manifest.sectors) {
  const S = manifest.sectors.size;
  const keyOf = (x: number, z: number) => `${Math.floor(x / S)}_${Math.floor(z / S)}`;
  const middle = (f: number[]) => {
    let x = 0, z = 0;
    const n = f.length / 2;
    for (let i = 0; i < n; i++) (x += f[i * 2]), (z += f[i * 2 + 1]);
    return keyOf(x / n, z / n);
  };
  // (a bin's solids as indices into solids, pushed in order: the buildings and the castle, the fences and the rest
  // come in that order already. A county has tens of millions: an object each ran the heap out.)
  type Bin = { solids: number[]; decks: Record<string, number[]>; roads: unknown[]; buildings: unknown[]; tiles: number[] };
  const bins = new Map<string, Bin>();
  const bin = (k: string) => {
    let b = bins.get(k);
    if (!b) bins.set(k, (b = { solids: [], decks: {}, roads: [], buildings: [], tiles: [] }));
    return b;
  };
  for (const [sx, sz] of manifest.sectors.list) bin(`${sx}_${sz}`);
  const solidParts = worldSolidParts(world, manifest.tileSize);
  const solids = [...solidParts.buildings, ...solidParts.fences, ...solidParts.rest];
  const built = world.solid.length, fenced = solidParts.fences.length;
  solids.forEach((f, k) => bin(middle(f)).solids.push(k));
  for (const [kind, v] of Object.entries(decksToJson(world.decks())))
    for (let i = 0; i + 6 < v.length; i += 7) {
      const b = bin(keyOf((v[i] + v[i + 2]) / 2, (v[i + 1] + v[i + 3]) / 2));
      (b.decks[kind] ??= []).push(...v.slice(i, i + 7));
    }
  // (each road's walls worked out now, against the buildings and the castle down to the ground, as the game's walk
  // network has them: the ports' network then asks nothing as sectors come)
  const grounded = buildObstacleIndex(world.solid.filter((_, k) => world.solidBottoms[k] === -Infinity), SOLID_CHUNK);
  for (const road of publicRoads) {
    const r = { ...road, walls: walkWalls(road, (x, z) => insideAny(x, z, grounded)) };
    const keys = new Set<string>();
    const p = r.points;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const n = Math.max(1, Math.ceil(Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) / 16));
      for (let k = 0; k <= n; k++) keys.add(keyOf(p[i] + ((p[i + 2] - p[i]) * k) / n, p[i + 1] + ((p[i + 3] - p[i + 1]) * k) / n));
    }
    for (const k of keys) bin(k).roads.push(r);
  }
  for (const b of world.buildings) bin(middle(b.points)).buildings.push({ id: b.id, kind: b.kind, name: b.name, base: b.base, top: b.top, floor: b.floor, ridge: b.ridge, points: b.points, door: b.door });
  manifest.tiles.forEach((t, k) => bin(keyOf((t.tx + 0.5) * manifest.tileSize, (t.tz + 0.5) * manifest.tileSize)).tiles.push(k));
  for (const [key, b] of bins) {
    const dir = `${out}sectors/${key}/`;
    mkdirSync(dir, { recursive: true });
    const nBuilt = b.solids.filter((k) => k < built).length, nFenced = b.solids.filter((k) => k >= built && k < built + fenced).length;
    writeFileSync(dir + "solids.bin", new Uint8Array(encodeSolids(b.solids.map((k) => solids[k]), nBuilt, nFenced, b.solids.map((k) => world.solidTops[k] ?? 0), b.solids.map((k) => world.solidBottoms[k] ?? -Infinity))));
    writeFileSync(dir + "decks.json", JSON.stringify(b.decks));
    writeFileSync(dir + "roads-public.json", JSON.stringify(b.roads));
    writeFileSync(dir + "buildings.json", JSON.stringify({ buildings: b.buildings }));
    const own = new Uint16Array(b.tiles.length * per * per);
    b.tiles.forEach((k, i) => own.set(floor.subarray(k * per * per, (k + 1) * per * per), i * per * per));
    writeFileSync(dir + "floor.bin", new Uint8Array(own.buffer));
    writeFileSync(dir + "sector.json", JSON.stringify({ tiles: b.tiles.map((k) => [manifest.tiles[k].tx, manifest.tiles[k].tz]) }));
  }
  writeFileSync(out + "sectors.json", JSON.stringify({ size: S, list: [...bins.keys()].map((k) => k.split("_").map(Number)) }));
  console.log(`sectors: ${bins.size}`);
}

// the rest the game reads (place names, the railway, the airfield), as they are
for (const f of ["places.json", "railway.json", "airfield.json", "water.json"]) {
  const bytes = read(WORLD + f);
  if (bytes) writeFileSync(out + f, new Uint8Array(bytes));
}

writeTextures();

// the blocks' units joined on
for (const block of blocks) {
  const head = out + `block-${block}.json`;
  const got = JSON.parse(readFileSync(head, "utf8")) as ShardOut;
  got.units = [];
  for await (const line of createInterface({ input: createReadStream(out + `block-${block}.units`), crlfDelay: Infinity })) if (line) got.units.push(JSON.parse(line));
  const joined = mergeShard(units, got, { pre: preUnits, preBytes }, packed);
  parts.push(...joined.parts);
  packed = joined.packed;
  unlinkSync(head);
  unlinkSync(out + `block-${block}.units`);
}
lap(`${blocks.length} blocks joined`);

const meshes = units.reduce((s, u) => s + u.meshes.length, 0);
// Each unit's meshes (what's read only when it's loaded) in pack-meta.bin, one JSON array a unit; pack.json lists the
// units themselves, small: [kind (0 always, 1 chunk, 2 stand-in), x, z, range, stand-in (-1: none), at, size]. A
// county's units' meshes are hundreds of MB of JSON: never read whole.
const KIND = { always: 0, chunk: 1, standin: 2 } as const;
const meta: Buffer[] = [];
let metaAt = 0;
const heads = units.map((u) => {
  const blob = Buffer.from(JSON.stringify(u.meshes));
  meta.push(blob);
  const head = [KIND[u.kind], u.x ?? 0, u.z ?? 0, u.range ?? 0, u.standIn ?? -1, metaAt, blob.length];
  metaAt += blob.length;
  return head;
});
writeFileSync(out + "pack-meta.bin", Buffer.concat(meta));
writeFileSync(
  out + "pack.json",
  JSON.stringify({
    version: 3,
    floor: { file: "floor.bin", step: FLOOR_STEP, samples: per, tileSize: manifest.tileSize, height: manifest.height, tiles: manifest.tiles.map((t) => [t.tx, t.tz]) },
    meta: "pack-meta.bin",
    parts,
    units: heads,
  }),
);
console.log(`baked ${units.length} units, ${meshes} meshes, ${(packed / 1048576).toFixed(0)} MB (${(raw / 1048576).toFixed(0)} MB inflated; ${left.length} chunks out of reach of any tile) in ${((Date.now() - t0) / 1000).toFixed(0)} s; first tile ${first.tx},${first.tz}`);
