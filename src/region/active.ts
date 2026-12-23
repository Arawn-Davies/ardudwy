import type { Region } from "./api";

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

/**
 * The region being played: one per run (a page, or a native session), decided here as this module is first
 * loaded, and never changed (going to another region is a new page or session). Modules read it as they load (the
 * sea's level, the pubs...), before any page code runs, so the page's address is read here and not by the page.
 */
const active: Region = (() => {
  const { search } = (globalThis as { location?: { search?: string } }).location ?? {};
  if (search === undefined) return regionFrom("");
  let left: string | null = null;
  try {
    left = localStorage.getItem(REGION_KEY);
  } catch {
    /* no storage: the default */
  }
  return startRegion(search, left);
})();

export const region = (): Region => active;

export const walkingStart = () => active.walkStart ?? active.start;
export const destinations = Object.values(PACKS).flatMap(({id,teleportNames}) =>
  teleportNames?.length ? [{id, names:teleportNames, label:teleportNames[0], shortcut:teleportNames[teleportNames.length-1].toLowerCase()}] : []
);
