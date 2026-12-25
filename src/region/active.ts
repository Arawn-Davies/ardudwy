import type { Region } from "./api";
import { joinedPack, mapOf } from "./joinedPack";

/** Every region pack in the build (regions/<id>/index.ts), by its id. */
const MODULES = import.meta.glob("../../regions/*/index.ts", { eager: true }) as Record<string, Record<string, unknown>>;
export const PACKS: Record<string, Region> = Object.fromEntries(
  Object.values(MODULES)
    .flatMap((m) => Object.values(m))
    .filter((v): v is Region => typeof v === "object" && v !== null && "api" in v && "id" in v)
    .map((r) => [r.id, r]),
);

/** The region played unless the address names another. */
export const DEFAULT_REGION = "gogledd-cymru";

/** The region an address's query names (`?region=<id>`), else the default; an id no pack has is warned of. */
export function regionFrom(search: string, warn: (message: string) => void = console.warn): Region {
  // (read by hand: QuickJS, the native ports' engine, has no URLSearchParams)
  const pair = search.replace(/^\?/, "").split("&").find((p) => p.split("=")[0] === "region");
  const id = pair === undefined ? null : decodeURIComponent((pair.split("=")[1] ?? "").replace(/\+/g, " "));
  if (id && Object.hasOwn(PACKS, id)) return PACKS[id];
  if (id) warn(`region "${id}": no such region pack; playing ${DEFAULT_REGION}`);
  return PACKS[DEFAULT_REGION];
}

/** Where the player's game last was, kept beside the save (src/save.ts): the region opened next time. The native
 * ports' host reads it too, before the game's made (ports/sdl/main.cpp). */
export const REGION_KEY = "ardudwy-region";

/** The region a page opens: the one its address names, or the default for a link to a place (?e=, ?n=); else the
 * one the game was left in. */
export function startRegion(search: string, left: string | null): Region {
  if (/[?&](region|e|n)=/.test(search) || !left || !Object.hasOwn(PACKS, left)) return regionFrom(search);
  return PACKS[left];
}

/** What a page plays: the map (a region, with those joined on to it), and where on it the page begins: in the region
 * its address names, or the one the game was left in (`from`). */
export type Opened = { region: Region; from: string; start: Region["start"] };

/** The page at an address's map. `&alone`: the one region by itself, as it's baked for the native ports (regionArg.ts). */
export function opened(search: string, left: string | null): Opened {
  const named = startRegion(search, left);
  if (/[?&]alone\b/.test(search)) return { region: named.joins ? { ...named, joins: undefined } : named, from: named.id, start: named.start };
  const { map, at } = mapOf(named.id, PACKS);
  return {
    region: map.joins ? joinedPack(map, map.joins, PACKS) : map,
    from: named.id,
    start: { ...named.start, x: named.start.x + at.x, z: named.start.z + at.z },
  };
}

/**
 * The map being played: one per run (a page, or a native session), decided here as this module is first loaded, and
 * never changed (going to another map is a new page or session). Modules read it as they load (the sea's level, the
 * pubs...), before any page code runs, so the page's address is read here and not by the page. (The native ports'
 * scripts have no address: the default region's own pack, its joined worlds the host's business.)
 */
const active: Opened = (() => {
  const { search } = (globalThis as { location?: { search?: string } }).location ?? {};
  if (search === undefined) {
    const r = regionFrom("");
    return { region: r, from: r.id, start: r.start };
  }
  let left: string | null = null;
  try {
    left = localStorage.getItem(REGION_KEY);
  } catch {
    /* no storage: the default */
  }
  return opened(search, left);
})();

export const region = (): Region => active.region;
/** Where on it this page begins, and in which region of it. */
export const opening = (): Opened => active;

/** Where you're put down on foot in a region: the one being played, or one joined on to it (where it stands there). */
export const walkingStart = (id = active.region.id): { x: number; z: number } => {
  const join = active.region.joins?.find((j) => j.region === id);
  const r = join ? PACKS[id] : active.region;
  const s = r.walkStart ?? r.start;
  return join ? { x: s.x + join.x, z: s.z + join.z } : s;
};

/** The pack something on the map is from, and how far that region's metres are moved: the map's own, for one that
 * says nothing (`Building.region`). */
export function homeOf(id?: string): { region: Region; x: number; z: number } {
  const known = homes.get(id);
  if (known) return known;
  const pack = id === undefined || !Object.hasOwn(PACKS, id) ? undefined : PACKS[id];
  const home = pack ? { region: pack, ...mapOf(pack.id, PACKS).at } : { region: active.region, x: 0, z: 0 };
  homes.set(id, home);
  return home;
}
const homes = new Map<string | undefined, { region: Region; x: number; z: number }>();

export const destinations = Object.values(PACKS).flatMap(({id,teleportNames}) =>
  teleportNames?.length ? [{id, names:teleportNames, label:teleportNames[0], shortcut:teleportNames[teleportNames.length-1].toLowerCase()}] : []
);
