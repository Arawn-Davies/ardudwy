import type { RegionBuilding } from "../world/houseStyle";
import type { SubstanceId } from "../items/substances";
import type { Neighbour } from "./travel";
import type { Tower } from "../world/castleDrawing";
import type { CastlePlan } from "../world/castlePlan";

/**
 * A region: one map's content and behaviour, given to the engine, which names no place itself
 * (docs/superpowers/specs/2026-12-19-regions-phase1-toolkit-design.md). A region pack (regions/<id>/index.ts)
 * exports one. Every part past the first few is optional: the engine does without what a region lacks.
 */

/** The version of this API a pack is written against. */
export const REGION_API = 1;

/** The sets of lines a region's people say from (src/npc/dialogue.ts strings them into conversations). */
export type DialogueSet = "greetings" | "tips" | "cheerio" | "startled" | "tea" | "gossip" | "home" | "shop" | "sells" | "jobs" | "craic" | "stories" | "jokes" | "banter";

/** Something said (and given or taken) at a bus stop. */
export type BusEncounter = { say: string; cash?: number; sanity?: number };

/** A range of world metres [low, high]. */
export type Span = [number, number];
/** An airfield's circuit: a point picked in each box (over the town, then out), then round at an x in `roundX`. */
export type Circuit = { over: { x: Span; z: Span }; out: { x: Span; z: Span }; roundX: Span };

/** How a region dresses its buildings and names its towns' parts (each part optional: src/region/look.ts). */
export type RegionLook = {
  /** Front door colours (sRGB). */
  doors?: number[];
  /** The colour of the steps up to doors (sRGB). */
  step?: number;
  /** A terraced house's width along its row, and the depths [shallow, deep] a row of them is taken to have. */
  terraceHouse?: { width: number; depth: [number, number] };
  /** A town split by height (`town`: Harlech's Upper and Lower Town; none named, every town): above `splitAbove`
   * metres the `upper` part, else the `lower`. */
  districts?: { town?: string; splitAbove: number; upper: string; lower: string };
  /** The big map's widest zoom, metres across. */
  mapRange?: number;
  /** What its places are built of: brick terraces, stone cottages, estates (world/houseStyle.ts). */
  building?: RegionBuilding;
};

/** Private land round a water body, reached through one gate you hold the key to: the water's OSM way, the gate,
 * half the gateway's width, and the wall's line either side of it [x0, z0, x1, z1]. */
export type PrivateZone = { water: number; gate: { x: number; z: number }; gatewayHalf: number; wall: [number, number, number, number] };

/** What talking to a named character gets you: something given (into your stash), or set upon. */
export type CharacterOutcome = { kind: "gift"; id: SubstanceId; count: number; say: string } | { kind: "attack"; say: string };

/** A named character on the paths (src/region/characters.ts runs them). */
export type Character = {
  name: string;
  /** Their size against anyone else's, and their speed, m/s (people walk at about 1.2). */
  scale: number;
  speed: number;
  /** Seconds they stay angry once they've gone for you. */
  anger: number;
  /** Where they keep to, each for `stay` seconds in turn (world metres, and how far they wander from it). */
  haunts: { name: string; x: number; z: number; r: number }[];
  stay: number;
  /** Shaggy from head to foot (the crowd's `hairy` dress). */
  hairy?: boolean;
  /** On the maps: their footprint's colour, and the map key's line for them. */
  map: { colour: string; key: string };
  /** What talking to them gets you (`rand` in [0, 1)): no conversation, just this. */
  talk(rand: () => number): CharacterOutcome;
};

export type View = { x: number; z: number; y: number; yaw: number; pitch: number };

export type Region = {
  gardens?: import("../world/gardens").GardenRow[];
  railProfile?: import("../world/railBed").RailProfile;
  railCuttings?: {x:number; z:number; halfWidth:number; halfLength:number; height:number}[];
  infill?: { id:number; base:number; top:number; points:number[]; kind:string; region?:string }[]; // (`region`: whose look it has, on a map of several)
  api: typeof REGION_API;
  /** Lower-case letters, digits and dashes: its pack's folder, and its world's under public/regions/. */
  id: string;
  names: { en: string; cy?: string };
  /** The languages it's played in, the first its own. */
  languages: string[];
  /** Where its world is served from, relative to the game's page. */
  worldPath: string;
  /** Metres above the datum: the sea's surface. */
  seaLevel: number;
  /** The datum bridges' decks are measured from (the sea's level at the coast's mean). */
  bridgeDatum: number;
  /** Where a new game's camera starts. */
  start: View;
  /** Tower centres in world metres, aligned with the road deck. */
  suspensionSpans?: import("../world/spanGrade").Span[];
  /** Landmarks drawn from the engine's own models (src/world/landmarks.ts), each where it stands (world metres,
   * facing `heading`), in place of the map's building(s) `replaces` (OSM ids: their footprints stay solid). */
  landmarks?: { model: "clockTower" | "maidOfHarlech"; x: number; z: number; heading?: number; replaces?: number[] }[];
  /** The regions joined on to this one as one map, and how far each is moved (src/region/joinedPack.ts). */
  joins?: import("./joinedPack").JoinedOn[];
  /** The regions reached from this one, by air (src/region/travel.ts): past an edge, arriving on approach to theirs. */
  neighbours?: Neighbour[];
  /** Console destination names for the on-foot spawn, primary name first. */
  teleportNames?: string[];
  /** Where the native ports put you down in a new game (a street, not the camera's view): the view's, if not given. */
  walkStart?: { x: number; z: number };
  /** What it says that names its places: the loading screen's lines by language, Welsh (or another language)
   * for its place names and people. */
  text?: { loading?: Partial<Record<"en" | "cy", string[]>>; cy?: Record<string, string> };
  /** Its pubs and bars: the OpenStreetMap building each is in, and its name. */
  pubs?: { building: number; name: string }[];
  /** Where a lost car is brought (world metres). */
  carPound?: { x: number; z: number; heading: number };
  /** What its people say, by set (each a plain line of the engine's where it has none). */
  dialogue?: Partial<Record<DialogueSet, string[]>>;
  /** What people waiting at a bus stop say or do. */
  busEncounters?: BusEncounter[];
  /** Its airfield: its name, where its runway is if the built airfield lacks one, and the circuit flown. */
  airfield?: { name: string; at: { x: number; z: number; heading: number }; circuit: Circuit };
  /** Named spots to be put down at (the god menu's teleport), besides its towns, stations and pubs. */
  spots?: { name: string; x: number; z: number }[];
  /** What the about page says the game is (English). */
  about?: string;
  /** Structures the world has (by their name in the manifest) with a measured plan and drawn towers. */
  structures?: Record<string, { plan: CastlePlan; towers?: Tower[] }>;
  /** Private land round a water body, reached through one gate (you hold the key): the water's OSM way, the
   * gate, half the gateway's width, and the wall's line either side of it [x0, z0, x1, z1]. */
  privateZones?: PrivateZone[];
  /** How it dresses its buildings and names its towns' parts. */
  look?: RegionLook;
  /** Its named characters, on the paths and the maps. */
  characters?: Character[];
  /** Ways mapped as walls that are barbed-wire fences on the ground (OSM way ids). */
  barbedWire?: string[];
};
