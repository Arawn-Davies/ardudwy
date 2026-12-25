/**
 * The map a page plays (docs/superpowers/specs/2026-12-24-one-map-design.md): the region's own world with those of the
 * regions joined on to it, as one. A region whose world isn't on the server is left off, and the rest played.
 */
import type { StartView } from "../camera/startView";
import { parseStartView } from "../camera/startView";
import type { Region } from "../region/api";
import { type Origin, worldToBng } from "./coords";
import { type JoinedWorld, type WorldFiles, joinManifests, joinedFiles, plainFiles, tileWorlds } from "./joinedFiles";
import { joinedWorld, moveAll, squaresOf } from "./joined";
import type { WorldManifest } from "./manifest";
import { tileExtent } from "./tileExtent";

type Extent = { x0: number; z0: number; x1: number; z1: number };

export type OpenMap = {
  /** The worlds of it, the region's own first. */
  worlds: JoinedWorld[];
  /** Them all as one (joinedFiles.ts). */
  manifest: WorldManifest;
  files: WorldFiles;
  /** Whose ground each place is on. */
  ground: ReturnType<typeof tileWorlds>;
  /** Where the National Grid's (0, 0) lies for the metres at a place: a region joined on keeps its own. */
  origin(x: number, z: number): Origin;
  /** A place's National Grid position. */
  bng(x: number, z: number): { e: number; n: number };
  /** The view an address asks for (?e=&n=...), in whichever region has ground there. */
  startView(search: string, fallback: StartView): StartView;
  /** places.json, of them all. */
  places(): Promise<unknown>;
  /** A world's railway.json, moved to where it stands. */
  railway(world: number): Promise<Record<string, unknown>>;
  /** Each world's map picture (the bake's map.png), and the box of ground it's of. */
  pictures(): { url: string; extent: Extent }[];
};

const boxOf = ({ tiles, tileSize: s }: WorldManifest, at: { x: number; z: number }): Extent => {
  const t = tileExtent(tiles);
  return { x0: t.tx0 * s + at.x, z0: t.tz0 * s + at.z, x1: (t.tx1 + 1) * s + at.x, z1: (t.tz1 + 1) * s + at.z };
};

export async function openMap(
  region: Region,
  packs: Record<string, Region>,
  from: { manifest: (dir: string) => Promise<WorldManifest>; fetchBuf: (url: string) => Promise<ArrayBuffer>; warn?: (message: string) => void },
): Promise<OpenMap> {
  const warn = from.warn ?? console.warn;
  const joins = (region.joins ?? []).filter((j) => Object.hasOwn(packs, j.region));
  const [own, ...others] = await Promise.allSettled([region, ...joins.map((j) => packs[j.region])].map((r) => from.manifest(r.worldPath)));
  if (own.status === "rejected") throw own.reason;
  const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
  let worlds: JoinedWorld[] = [{ region: region.id, dir: region.worldPath, at: { x: 0, z: 0 }, manifest: own.value }];
  others.forEach((o, k) => {
    const { region: id, x, z, backdrop } = joins[k];
    if (o.status === "fulfilled") worlds.push({ region: id, dir: packs[id].worldPath, at: { x, z }, backdrop, manifest: o.value });
    else warn(`${id} left off the map: ${why(o.reason)}`);
  });
  let manifest = own.value;
  if (worlds.length > 1)
    try {
      manifest = joinManifests(worlds);
    } catch (e) {
      // (one built another way: the region by itself, rather than nothing)
      warn(`the other regions left off the map: ${why(e)}`);
      worlds = worlds.slice(0, 1);
    }
  const files = worlds.length > 1 ? joinedFiles(worlds, from.fetchBuf) : plainFiles(region.worldPath, from.fetchBuf);
  const ground = tileWorlds(manifest, worlds);
  const origins = worlds.map(({ at, manifest: { origin: o } }): Origin => ({ e: o.e - at.x, n: o.n + at.z }));
  const origin = (x: number, z: number) => origins[Math.max(0, ground.at(x, z))];
  const text = async (url: string) => new TextDecoder().decode(await from.fetchBuf(url));
  return {
    worlds, manifest, files, ground, origin,
    bng: (x, z) => worldToBng(x, z, origin(x, z)),
    startView(search, fallback) {
      const views = origins.map((o) => parseStartView(search, o, fallback));
      return (/[?&](e|n)=/.test(search) && views.find((v, k) => ground.at(v.x, v.z) === k)) || views[0];
    },
    async places() {
      const [first, ...rest] = await Promise.all(worlds.map((w, k) => (k ? text(w.dir + "places.json").catch(() => "") : text(w.dir + "places.json"))));
      const squares = worlds.map((w) => JSON.stringify(w.manifest.sectors ?? {}));
      return JSON.parse(joinedWorld("places", first, rest.map((t, k) => ({ ...worlds[k + 1].at, text: t })),
        worlds.length > 1 ? squaresOf(squares[0], worlds.slice(1).map((w, k) => ({ ...w.at, text: squares[k + 1] }))) : undefined));
    },
    async railway(world) {
      const { dir, at } = worlds[world];
      const j = JSON.parse(await text(dir + "railway.json")) as Record<string, unknown>;
      if (world) for (const v of Object.values(j)) moveAll(v, at);
      return j;
    },
    pictures: () => worlds.map((w) => ({ url: w.dir + "map.png", extent: boxOf(w.manifest, w.at) })),
  };
}
