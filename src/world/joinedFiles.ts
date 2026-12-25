/**
 * Several built worlds loaded as one map by the web game (docs/superpowers/specs/2026-12-24-one-map-design.md): one
 * manifest of them all, and their files read from each one's own folder, moved to where that world stands as they
 * come. What loads the world (world.ts) sees one world, its later parts' files named "@1/...", "@2/...".
 */
import { type At, joinedWorld, moveAll } from "./joined";
import type { WorldManifest } from "./manifest";
import { type Sector, sectorKey } from "./sectors";

/** A world of the map: the region it's of, its folder's address, how far it's moved, and whether its distant ground
 * is drawn (it is, if not given; the first's always is). */
export type JoinedWorld = { region: string; dir: string; at: At; backdrop?: boolean; manifest: WorldManifest };

/** Where a world's files come from, each by its name in the world's folder. */
export type WorldFiles = { buf(file: string): Promise<ArrayBuffer>; json(file: string): Promise<unknown> };

const parse = (buf: ArrayBuffer): unknown => JSON.parse(new TextDecoder().decode(buf));

/** One world's own files, as they are. */
export const plainFiles = (dir: string, fetchBuf: (url: string) => Promise<ArrayBuffer>): WorldFiles => ({
  buf: (file) => fetchBuf(dir + file),
  json: async (file) => parse(await fetchBuf(dir + file)),
});

/** A world's file, named as the joined map's. */
const named = (world: number, file: string) => (world ? `@${world}/${file}` : file);

/** The numbers kept for each world's items (its roads', buildings' and plants' places in its own lists): more than any
 * has, and four worlds' in 32 bits (the plants' are). */
const NUMBERS = 1_000_000_000;

/** What must be the same in every world of a map: how its ground is cut up and written. */
const form = (m: WorldManifest) =>
  JSON.stringify([m.tileSize, m.samples, m.height, m.cover, m.coarse?.samples, m.coarse?.cover?.samples, m.far?.samples, m.far?.cover?.samples, m.sectors?.size, m.vegetation?.trees.file, m.vegetation?.bushes.file]);

/** Each world's squares as the map's, in `worlds`' order (a square two have ground in is two: sectors.ts). */
function squares(worlds: JoinedWorld[]): { list: Sector[]; from: Map<string, { world: number; own: string }> } {
  const text = (m: WorldManifest) => JSON.stringify({ size: m.sectors!.size, list: m.sectors!.list });
  const { list } = JSON.parse(joinedWorld("sectors", text(worlds[0].manifest), worlds.slice(1).map((w) => ({ ...w.at, text: text(w.manifest) })))) as { list: Sector[] };
  const from = new Map<string, { world: number; own: string }>();
  let i = 0;
  worlds.forEach((w, world) => {
    for (const s of w.manifest.sectors!.list) from.set(sectorKey(list[i++]), { world, own: sectorKey(s) });
  });
  return { list, from };
}

/** The worlds as one: the first's manifest with the others' tiles, squares and structures after its own. */
export function joinManifests(worlds: JoinedWorld[]): WorldManifest {
  const first = worlds[0].manifest;
  if (worlds.length > 4) throw new Error("no more than four worlds to a map");
  for (const { region, at, manifest: m } of worlds) {
    if (!m.far || !m.sectors) throw new Error(`${region}: built before a map could have several worlds`);
    if (form(m) !== form(first)) throw new Error(`${region}: its ground is cut up another way`);
    if (!Number.isInteger(at.x / m.sectors.size) || !Number.isInteger(at.z / m.sectors.size)) throw new Error(`${region}: must be moved by whole squares`);
  }
  const size = first.tileSize;
  const tiles: WorldManifest["tiles"] = [];
  const parts: NonNullable<NonNullable<WorldManifest["far"]>["parts"]> = [];
  worlds.forEach(({ at, manifest: m }, k) => {
    const dx = at.x / size, dz = at.z / size, from = tiles.length;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const t of m.tiles) {
      const tx = t.tx + dx, tz = t.tz + dz;
      tiles.push(k ? { ...t, tx, tz, file: named(k, t.file), ...(t.cover ? { cover: named(k, t.cover) } : {}) } : t);
      x0 = Math.min(x0, tx), x1 = Math.max(x1, tx + 1), z0 = Math.min(z0, tz), z1 = Math.max(z1, tz + 1);
    }
    parts.push({
      file: named(k, m.far!.file), ...(m.far!.cover ? { cover: named(k, m.far!.cover.file) } : {}),
      from, count: m.tiles.length, x0: x0 * size, z0: z0 * size, x1: x1 * size, z1: z1 * size,
    });
  });
  return {
    ...first,
    tiles,
    attribution: [...new Set(worlds.flatMap((w) => w.manifest.attribution))],
    far: { ...first.far!, parts },
    sectors: { ...first.sectors!, list: squares(worlds).list },
    // (named for their region: a like name isn't the first's own, which the region has a plan of)
    structures: worlds.flatMap(({ region, at, manifest: m }, k) =>
      k ? m.structures.map((s) => ({ ...s, name: `${region}: ${s.name}`, file: named(k, s.file), x: s.x + at.x, z: s.z + at.z })) : m.structures),
    backdrops: worlds.flatMap(({ at, backdrop, manifest: { backdrop: b } }, k) => (k && backdrop !== false ? [{ ...b, file: named(k, b.file), ...at, part: k }] : [])),
  };
}

/** The worlds' files, by the joined manifest's names. */
export function joinedFiles(worlds: JoinedWorld[], fetchBuf: (url: string) => Promise<ArrayBuffer>): WorldFiles {
  const { from } = squares(worlds);
  /** Whose file it is, its name there, and for a square's, which of its files. */
  const find = (file: string): { world: number; own: string; part?: string } => {
    const other = /^@(\d+)\/(.*)$/.exec(file);
    if (other) return { world: Number(other[1]), own: other[2] };
    const square = /^sectors\/([^/]+)\/(.*)$/.exec(file);
    const at = square && from.get(square[1]);
    return at ? { world: at.world, own: `sectors/${at.own}/${square[2]}`, part: square[2] } : { world: 0, own: file };
  };
  return {
    async buf(file) {
      const { world, own, part } = find(file);
      const buf = await fetchBuf(worlds[world].dir + own);
      if (!world || !part) return buf;
      if (part.endsWith(".idx")) return new Uint32Array(buf).map((n) => n + world * NUMBERS).buffer;
      if (part.endsWith(".bin") && !part.startsWith("coarse")) {
        // its plants: x, z and height each
        const { at } = worlds[world], p = new Float32Array(buf.slice(0));
        for (let i = 0; i < p.length; i += 3) (p[i] += at.x), (p[i + 1] += at.z);
        return p.buffer;
      }
      return buf;
    },
    async json(file) {
      if (file === "airfield.json") {
        const texts = await Promise.all(worlds.map(async (w) => fetchBuf(w.dir + file).then((b) => new TextDecoder().decode(b), () => "")));
        return JSON.parse(joinedWorld("airfield", texts[0], worlds.slice(1).map((w, k) => ({ ...w.at, text: texts[k + 1] }))));
      }
      const { world, own, part } = find(file);
      const j = parse(await fetchBuf(worlds[world].dir + own)) as Record<string, unknown>;
      if (!world || !part) return j;
      const { at, region, manifest } = worlds[world];
      if (part === "tiles.json") {
        const dx = at.x / manifest.tileSize, dz = at.z / manifest.tileSize;
        return { ...j, tiles: (j.tiles as [number, number][]).map(([tx, tz]) => [tx + dx, tz + dz]) };
      }
      for (const list of Object.values(j))
        if (Array.isArray(list))
          for (const it of list as { n?: number; region?: string }[]) {
            moveAll(it, at);
            if (it.n !== undefined) it.n += world * NUMBERS;
            if (part === "buildings.json") it.region = region; // (what it's built of is that region's: houseStyle.ts)
          }
      return j;
    },
  };
}

/** Whose ground each place is on: the number of the world with a tile there, or -1. (A cell a tile, not a set of their
 * names: a map of 250,000 tiles.) */
export function tileWorlds(joined: WorldManifest, worlds: { manifest: { tiles: readonly unknown[] } }[]): { has(tx: number, tz: number): boolean; at(x: number, z: number): number } {
  let tx0 = Infinity, tx1 = -Infinity, tz0 = Infinity, tz1 = -Infinity;
  for (const { tx, tz } of joined.tiles) (tx0 = Math.min(tx0, tx)), (tx1 = Math.max(tx1, tx)), (tz0 = Math.min(tz0, tz)), (tz1 = Math.max(tz1, tz));
  const wide = joined.tiles.length ? tx1 - tx0 + 1 : 0, deep = joined.tiles.length ? tz1 - tz0 + 1 : 0;
  const of = new Uint8Array(wide * deep);
  let i = 0;
  worlds.forEach((w, k) => {
    for (const end = i + w.manifest.tiles.length; i < end; i++) of[(joined.tiles[i].tz - tz0) * wide + joined.tiles[i].tx - tx0] = k + 1;
  });
  const world = (tx: number, tz: number) => (tx >= tx0 && tx <= tx1 && tz >= tz0 && tz <= tz1 ? of[(tz - tz0) * wide + tx - tx0] : 0) - 1;
  return { has: (tx, tz) => world(tx, tz) >= 0, at: (x, z) => world(Math.floor(x / joined.tileSize), Math.floor(z / joined.tileSize)) };
}
