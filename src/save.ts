import { readGarage, type Garage } from "./player/garage";
import { appearanceFrom, type Appearance } from "./npc/appearance";
import { DEFAULT_REGION, region } from "./region/active";
import { SUBSTANCE_IDS } from "./items/substances";

/** What is kept between visits, in the browser's local storage. */
export type SaveState = {
  version: 1;
  garage?: Garage;
  appearance?: Appearance;
  mode: "fly" | "walk" | "drive";
  camera: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  walker: { x: number; y: number; z: number };
  car?: { x: number; z: number; heading: number; speed: number; damage?: number };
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
  /** The date, as days since 1 January 1970. */
  day?: number;
  /** Game time, minutes past midnight. */
  minutes?: number;
  /** The weather. */
  weather?: "clear" | "cloudy" | "rain" | "fog" | "snow" | "thunderstorm";
  /** Saved while down (the Wasted screen up): you come round at a health centre, not where you fell. */
  down?: boolean;
  /** Saved in a boat: which mooring's boat (boats/moorings.json), and where it lay. */
  boat?: { mooring: number; x: number; z: number; heading: number };
};

/** Where a region's game is kept (localStorage, or a file natively): the default region's where saves always were,
 * any other's its own, so a game made in one region never loads in another. */
export const saveKey = (regionId: string) => (regionId === DEFAULT_REGION ? "ardudwy.save" : `ardudwy.save.${regionId}`);
/** The region being played's. */
export const SAVE_KEY = saveKey(region().id);

export function serialiseSave(s: SaveState): string {
  return JSON.stringify(s);
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const point = (v: unknown, keys: string[]) =>
  typeof v === "object" && v !== null && keys.every((k) => finite((v as Record<string, unknown>)[k]));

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
  if (o.garage) s.garage = readGarage(o.garage as Garage);
  if (o.appearance) s.appearance = appearanceFrom(o.appearance);
  if (point(o.boat, ["mooring", "x", "z", "heading"])) {
    const b = o.boat as { mooring: number; x: number; z: number; heading: number };
    s.boat = { mooring: Math.trunc(b.mooring), x: b.x, z: b.z, heading: b.heading }; // (a damaged one: left out, the rest loads)
  }
  if (o.car !== undefined) {
    const c = o.car as { x: number; z: number; heading: number; speed: number; damage?: unknown };
    s.car = { x: c.x, z: c.z, heading: c.heading, speed: Math.max(-20, Math.min(80, c.speed)) }; // no car goes faster
    if (typeof c.damage === "number" && Number.isFinite(c.damage)) s.car.damage = Math.max(0, Math.min(100, c.damage)); // a wreck stays a wreck
  }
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
