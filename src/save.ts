import { readGarage, type Garage } from "./player/garage";
import { appearanceFrom, type Appearance } from "./npc/appearance";
import { DEFAULT_REGION, PACKS } from "./region/active";
import { SUBSTANCE_IDS } from "./items/substances";

export type SavedCar = { x: number; z: number; heading: number; speed: number; damage?: number; fuel?: number };

/** What is kept between visits, in the browser's local storage: one game, whichever region you're in. */
export type SaveState = {
  version: 1;
  /** The region you're in: the camera, walker, car and boat are places there. All the rest is you, whichever it is. */
  region?: string;
  /** Your car where you left it in the other regions, by region. */
  elsewhere?: Record<string, SavedCar>;
  garage?: Garage;
  appearance?: Appearance;
  mode: "fly" | "walk" | "drive";
  camera: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  walker: { x: number; y: number; z: number };
  car?: SavedCar;
  health: number;
  wanted: number;
  /** 1-based weapon number. */
  weapon: number;
  /** What you carry, by substance id. */
  stash?: Record<string, number>;
  /** 0 to 100. */
  sanity?: number;
  /** Pounds in your pocket. */
  cash?: number;
  /** Weapons you own, by id. */
  owned?: string[];
  /** Rounds in each gun: in the magazine and spare. */
  ammo?: Record<string, { mag: number; spare: number }>;
  /** Wearing the jetpack. */
  jetpack?: boolean;
  jetFuel?: number;
  jetNitrous?: number;
  /** The date, as days since 1 January 1970. */
  day?: number;
  /** Game time, minutes past midnight. */
  minutes?: number;
  /** The weather. */
  weather?: "clear" | "cloudy" | "rain" | "fog" | "snow" | "thunderstorm";
  /** Saved while down (the Wasted screen up): you come round at a health centre, not where you fell. */
  down?: boolean;
  /** Saved in a boat: which mooring's boat (boats/moorings.json), and where it lay. */
  boat?: { mooring: number; x: number; z: number; heading: number; fuel?: number };
};

/** Where games were kept when each region had its own (localStorage, or a file natively). One of them goes on as the
 * game for every region, the other's kept to load (game/saveGames.ts). */
export const saveKey = (regionId: string) => (regionId === DEFAULT_REGION ? "ardudwy.save" : `ardudwy.save.${regionId}`);

/** The game as it's taken up in region `id`: as it is, if you were there (`here`). Else all of you, but none of where
 * you were: on foot, wherever the region starts you; the car you left there; and yours here left where it is. */
export function savedIn(s: SaveState, id: string): { state: SaveState; here: boolean } {
  if (!s.region || s.region === id) return { state: s, here: true };
  const { car, boat: _boat, down, ...you } = s;
  const { [id]: mine, ...elsewhere } = s.elsewhere ?? {};
  if (car) elsewhere[s.region] = { ...car, speed: 0 };
  // (gone down as you left: you've come round by now)
  return { state: { ...you, ...(down ? { health: 100 } : {}), region: id, mode: "walk", elsewhere, ...(mine ? { car: mine } : {}) }, here: false };
}

export function serialiseSave(s: SaveState): string {
  return JSON.stringify(s);
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const point = (v: unknown, keys: string[]) =>
  typeof v === "object" && v !== null && keys.every((k) => finite((v as Record<string, unknown>)[k]));

const isRegion = (v: unknown): v is string => typeof v === "string" && Object.hasOwn(PACKS, v);
const readCar = (c: { x: number; z: number; heading: number; speed: number; damage?: unknown; fuel?: unknown }): SavedCar => ({
  x: c.x, z: c.z, heading: c.heading,
  speed: Math.max(-20, Math.min(80, c.speed)), // no car goes faster
  ...(finite(c.fuel) ? { fuel: Math.max(0,Math.min(1,c.fuel)) } : {}),
  ...(finite(c.damage) ? { damage: Math.max(0, Math.min(100, c.damage)) } : {}), // a wreck stays a wreck
});

/** A saved game, or undefined for anything missing, old or damaged. */
export function parseSave(text: string | null): SaveState | undefined {
  if (!text) return undefined;
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof o !== "object" || o === null || o.version !== 1) return undefined;
  if (o.mode !== "fly" && o.mode !== "walk" && o.mode !== "drive") return undefined;
  if (!point(o.camera, ["x", "y", "z"]) || !point(o.walker, ["x", "y", "z"])) return undefined;
  if (![o.yaw, o.pitch, o.health, o.wanted, o.weapon].every(finite)) return undefined;
  if (o.car !== undefined && !point(o.car, ["x", "z", "heading", "speed"])) return undefined;
  const s: SaveState = {
    version: 1,
    mode: o.mode,
    camera: o.camera as SaveState["camera"],
    yaw: o.yaw as number,
    pitch: Math.max(-1.56, Math.min(1.56, o.pitch as number)), // never past straight up or down (the view would flip)
    walker: o.walker as SaveState["walker"],
    health: Math.min(100, Math.max(1, o.health as number)),
    wanted: Math.min(5, Math.max(0, Math.round(o.wanted as number))),
    weapon: o.weapon as number,
  };
  if (isRegion(o.region)) s.region = o.region;
  if (typeof o.elsewhere === "object" && o.elsewhere !== null) {
    s.elsewhere = {};
    for (const [id, c] of Object.entries(o.elsewhere)) if (isRegion(id) && point(c, ["x", "z", "heading", "speed"])) s.elsewhere[id] = readCar(c as SavedCar);
  }
  if (o.garage) s.garage = readGarage(o.garage as Garage);
  if (o.appearance) s.appearance = appearanceFrom(o.appearance);
  if (point(o.boat, ["mooring", "x", "z", "heading"])) {
    const b = o.boat as { mooring: number; x: number; z: number; heading: number; fuel?: number };
    s.boat = { mooring: Math.trunc(b.mooring), x: b.x, z: b.z, heading: b.heading, ...(finite(b.fuel)?{fuel:Math.max(0,Math.min(1,b.fuel))}:{}) }; // (a damaged one: left out, the rest loads)
  }
  if (o.car !== undefined) s.car = readCar(o.car as SavedCar);
  if (o.ammo && typeof o.ammo === "object") {
    s.ammo = {};
    for (const [id, v] of Object.entries(o.ammo as Record<string, unknown>)) {
      const a = v as { mag?: unknown; spare?: unknown };
      if (a && Number.isInteger(a.mag) && Number.isInteger(a.spare) && (a.mag as number) >= 0 && (a.spare as number) >= 0) s.ammo[id] = { mag: a.mag as number, spare: a.spare as number };
    }
  }
  if (Array.isArray(o.owned) && o.owned.every((v) => typeof v === "string")) s.owned = o.owned as string[];
  if (Number.isInteger(o.day)) s.day = o.day as number;
  if (finite(o.minutes)) s.minutes = ((o.minutes % 1440) + 1440) % 1440;
  if (o.weather === "clear" || o.weather === "cloudy" || o.weather === "rain" || o.weather === "fog" || o.weather === "snow" || o.weather === "thunderstorm") s.weather = o.weather;
  if (o.down === true) s.down = true;
  if (finite(o.jetFuel)) s.jetFuel = Math.max(0, Math.min(1, o.jetFuel));
  if (finite(o.jetNitrous)) s.jetNitrous = Math.max(0, Math.min(1, o.jetNitrous));
  if (o.jetpack === true) s.jetpack = true;
  if (finite(o.cash)) s.cash = Math.max(0, Math.round(o.cash * 100) / 100); // to the penny: drinks cost £4.20
  if (finite(o.sanity)) s.sanity = Math.min(100, Math.max(1, o.sanity));
  if (typeof o.stash === "object" && o.stash !== null) {
    const kept: Record<string, number> = {};
    for (const [id, n] of Object.entries(o.stash as Record<string, unknown>)) {
      if (SUBSTANCE_IDS.includes(id as never) && finite(n)) kept[id] = Math.max(0, Math.round(n));
    }
    s.stash = kept;
  }
  return s;
}
