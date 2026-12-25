import type { Building } from "./buildings";
import type { SkinName } from "./skins";
import { homeOf } from "../region/active";

/**
 * What kind of building each one is, and so what it's built of. OpenStreetMap says so little (a handful of
 * buildings in a county give their brick or slate) that it's worked out: from what the map calls it, its size and
 * shape, and where it stands (`Region.look.building`: which kinds of house a place is made of). Houses near one
 * another mostly share a kind, as an estate or a terrace built together does; a row's houses always do.
 */
export type StyleName =
  | "gritstone" | "rubble" | "pebbledash" | "whiteRender" | "colourRender" | "whitewash"
  | "redTerrace" | "darkTerrace" | "stoneTerrace" | "interwar" | "interwarBrick" | "council" | "postwar" | "buffEstate" | "modern" | "bungalow"
  | "victorianCity" | "stoneCity" | "concreteCity" | "modernCity"
  | "civicStone" | "civicBrick" | "industrial" | "barn" | "stoneBarn" | "shed" | "caravan";

export type WindowStyle = {
  kind: "sash" | "casement" | "picture" | "strip";
  /** Width, height, the sill above the floor, and the most metres between centres. */
  w: number;
  h: number;
  sill: number;
  spacing: number;
};

type Spec = {
  wall: SkinName;
  /** The wall's average colours (sRGB): one is chosen for each house, or for the whole row (`rowTint`). */
  tints: number[];
  rowTint?: boolean;
  /** Above the ground floor, where that's faced differently (a brick house, rendered upstairs). */
  upper?: { wall: SkinName; tints: number[] };
  roof: SkinName;
  roofTints: number[];
  hip?: number; // the share of its houses with hipped roofs
  window: WindowStyle;
  frames: number[];
  /** Lintels and sills: their colour (sRGB). */
  dressing: number;
  /** Lintels: a slab, a brick arch, or none (render carried over). */
  lintel: "slab" | "none";
  /** The share of its houses with a bay window by the front door. */
  bay?: number;
  chimney: number; // the share with a stack
  flat?: boolean;
  gutter: number;
  /** A cornice along the top of its walls. */
  cornice?: boolean;
};

const SASH: WindowStyle = { kind: "sash", w: 0.98, h: 1.55, sill: 0.75, spacing: 2.9 };
const COTTAGE: WindowStyle = { kind: "sash", w: 0.9, h: 1.15, sill: 0.9, spacing: 3.2 };
const WIDE: WindowStyle = { kind: "casement", w: 1.75, h: 1.2, sill: 0.9, spacing: 3.6 };
const MODERN: WindowStyle = { kind: "casement", w: 1.2, h: 1.15, sill: 0.95, spacing: 3.3 };
const OFFICE: WindowStyle = { kind: "picture", w: 1.5, h: 1.6, sill: 0.8, spacing: 2.5 };
const STRIP: WindowStyle = { kind: "strip", w: 2.2, h: 1.4, sill: 0.95, spacing: 2.5 };

const WHITE = [0xf1f1ee, 0xf1f1ee, 0xf1f1ee, 0xe6e4dc];
const SLATE = [0x565b62, 0x5d6167, 0x4f545c, 0x62636a];
const BROWN = [0x5f4b3f, 0x6a5244, 0x574840, 0x71594a];
const RED_TILE = [0x7f4e3c, 0x8a5641, 0x744a3c];
const GREY_TILE = [0x66645f, 0x5c5b58, 0x716c64];
const BRICK = [0xb0714f, 0xb87a58, 0xa86a4c, 0xb47c5e];
const RENDER = [0xe4e1d8, 0xdedbd2, 0xe8e2d2, 0xd9d6cf, 0xe3dcc8];

export const STYLES: Record<StyleName, Spec> = {
  // Gwynedd: squared grey grit, rubble, brown-grey pebbledash, and white render under slate
  gritstone: { wall: "stoneSquared", tints: [0x7d7d79, 0x74746f, 0x86847d, 0x6e6f6c], roof: "slate", roofTints: SLATE, window: SASH, frames: WHITE, dressing: 0x8d8b84, lintel: "slab", chimney: 1, gutter: 0x2a2b2d },
  rubble: { wall: "stoneRubble", tints: [0x7b776c, 0x838074, 0x716f68], roof: "slate", roofTints: SLATE, window: COTTAGE, frames: WHITE, dressing: 0x85827a, lintel: "slab", chimney: 1, gutter: 0x2a2b2d },
  pebbledash: { wall: "pebbledash", tints: [0x8f8778, 0x99907f, 0xa39c8e, 0x877f72, 0xb3ada0], roof: "slate", roofTints: SLATE, hip: 0.15, window: SASH, frames: WHITE, dressing: 0xd8d5cb, lintel: "none", bay: 0.25, chimney: 0.9, gutter: 0x2f3032 },
  whiteRender: { wall: "roughcast", tints: RENDER, roof: "slate", roofTints: SLATE, hip: 0.1, window: { ...SASH, h: 1.4, sill: 0.85 }, frames: [0xf1f1ee, 0x35383c, 0xf1f1ee], dressing: 0xcfccc3, lintel: "none", bay: 0.2, chimney: 0.85, gutter: 0x303133 },
  colourRender: { wall: "render", tints: [0xd8c9a5, 0xc9d3d6, 0xdcc3b4, 0xc8d0b8, 0xe2d6b8, 0xb9c6cf], roof: "slate", roofTints: SLATE, window: SASH, frames: WHITE, dressing: 0xe9e6dd, lintel: "slab", bay: 0.3, chimney: 0.9, gutter: 0x303133 },
  whitewash: { wall: "renderWorn", tints: [0xd9d7ce, 0xcfccc2, 0xdedcd5], roof: "slate", roofTints: SLATE, window: COTTAGE, frames: [0xf1f1ee, 0x3a4a3d, 0x6a2c2a], dressing: 0xb9b6ac, lintel: "none", chimney: 1, gutter: 0x2a2b2d },
  // brick towns
  redTerrace: { wall: "brickOrange", tints: BRICK, rowTint: true, roof: "slate", roofTints: [...SLATE, 0x5f4b3f], window: SASH, frames: WHITE, dressing: 0xb9ab94, lintel: "slab", bay: 0.35, chimney: 1, gutter: 0x26272a },
  darkTerrace: { wall: "brickOld", tints: [0x96604a, 0x9e6850, 0x8c5844], rowTint: true, roof: "slate", roofTints: SLATE, window: SASH, frames: WHITE, dressing: 0xaa9c86, lintel: "slab", bay: 0.45, chimney: 1, gutter: 0x26272a },
  stoneTerrace: { wall: "stoneBlocks", tints: [0x7a7872, 0x716f6a, 0x85827a], rowTint: true, roof: "slate", roofTints: SLATE, window: SASH, frames: WHITE, dressing: 0x9b978c, lintel: "slab", chimney: 1, gutter: 0x26272a },
  interwar: { wall: "brickOrange", tints: BRICK, upper: { wall: "pebbledash", tints: [0xd2cbbb, 0xc4bcab, 0xddd8cb, 0xb9b1a1] }, roof: "tilePlain", roofTints: [...BROWN, ...RED_TILE], hip: 0.75, window: WIDE, frames: WHITE, dressing: 0xcfc7b7, lintel: "none", bay: 0.85, chimney: 1, gutter: 0x2c2c2e },
  interwarBrick: { wall: "brickRed", tints: BRICK, roof: "tilePlain", roofTints: [...BROWN, ...RED_TILE], hip: 0.6, window: WIDE, frames: WHITE, dressing: 0x96573f, lintel: "slab", bay: 0.7, chimney: 1, gutter: 0x2c2c2e },
  council: { wall: "brickSmooth", tints: [0xac7257, 0xb37b5f, 0xa46c54], rowTint: true, roof: "tileOld", roofTints: BROWN, hip: 0.4, window: { ...WIDE, w: 1.5 }, frames: WHITE, dressing: 0xb7ab98, lintel: "slab", chimney: 1, gutter: 0x2c2c2e },
  postwar: { wall: "brickSmooth", tints: [0xb5805f, 0xad775a, 0xbd8a6b], roof: "tileConcrete", roofTints: [...BROWN, ...GREY_TILE], hip: 0.15, window: WIDE, frames: WHITE, dressing: 0xa39786, lintel: "none", chimney: 0.6, gutter: 0x2b2b2d },
  buffEstate: { wall: "brickBuff", tints: [0xb2946f, 0xbd9f7a, 0xa88a68], roof: "tileConcrete", roofTints: [...BROWN, ...GREY_TILE], hip: 0.1, window: MODERN, frames: [0xf1f1ee, 0x5b4030, 0xf1f1ee], dressing: 0xb09674, lintel: "none", chimney: 0.35, gutter: 0x2b2b2d },
  modern: { wall: "brickSmooth", tints: [0xb57a5c, 0xbf8a6a, 0xab7056, 0xc2a07e], roof: "tilePan", roofTints: [0x6e5548, 0x5e5d5b, 0x7a4f3f], hip: 0.2, window: MODERN, frames: [0xf1f1ee, 0xf1f1ee, 0x4a4d50], dressing: 0xc9bda8, lintel: "slab", chimney: 0.15, gutter: 0x232426 },
  bungalow: { wall: "roughcast", tints: RENDER, roof: "tileConcrete", roofTints: [...GREY_TILE, ...BROWN], hip: 0.45, window: WIDE, frames: WHITE, dressing: 0xcfccc3, lintel: "none", chimney: 0.6, gutter: 0x303133 },
  // town and city centres
  victorianCity: { cornice: true, wall: "brickOld", tints: [0x9c6750, 0xa8715a, 0x90604c, 0xb07c62], roof: "slate", roofTints: SLATE, window: { ...SASH, w: 1.1, h: 1.7, sill: 0.65, spacing: 2.4 }, frames: WHITE, dressing: 0xc5b699, lintel: "slab", chimney: 0.7, gutter: 0x26272a },
  stoneCity: { cornice: true, wall: "stoneSquared", tints: [0xb8ab92, 0xaa9e88, 0xc3b8a2], roof: "slate", roofTints: SLATE, window: { ...SASH, w: 1.15, h: 1.75, sill: 0.6, spacing: 2.5 }, frames: WHITE, dressing: 0xc9bda6, lintel: "slab", chimney: 0.4, gutter: 0x26272a },
  concreteCity: { wall: "concrete", tints: [0xa8a59b, 0x9b988f, 0xb4b0a5], roof: "felt", roofTints: [0x55565a], window: STRIP, frames: [0x55585c, 0xd9d9d5], dressing: 0x9b988f, lintel: "none", chimney: 0, flat: true, gutter: 0x3a3b3d },
  modernCity: { wall: "brickSmooth", tints: [0xb07a60, 0x9c6c58, 0xc0a482], roof: "felt", roofTints: [0x55565a], window: OFFICE, frames: [0x3c4044, 0x3c4044, 0xe2e2de], dressing: 0xb5ab99, lintel: "none", chimney: 0, flat: true, gutter: 0x3a3b3d },
  // the rest
  civicStone: { wall: "stoneCoursed", tints: [0x8c8779, 0x99917f, 0x807c70], roof: "slate", roofTints: SLATE, window: { ...SASH, w: 0.85, h: 1.65, sill: 0.9, spacing: 3.4 }, frames: [0x44484c], dressing: 0xada48f, lintel: "slab", chimney: 0, gutter: 0x26272a },
  civicBrick: { wall: "brickRough", tints: [0xa56d50, 0x9b6650, 0xb27c60], roof: "tileOld", roofTints: BROWN, window: OFFICE, frames: WHITE, dressing: 0xbfb39c, lintel: "slab", chimney: 0.2, gutter: 0x2b2b2d },
  industrial: { wall: "metal", tints: [0x9aa1a3, 0x7f8b92, 0xb5b8b5, 0x6d7a72, 0x8c9296], roof: "metal", roofTints: [0x8b9092, 0x7b8184, 0x9da0a0], window: STRIP, frames: [0x55585c], dressing: 0x7f8486, lintel: "none", chimney: 0, gutter: 0x55585c },
  barn: { wall: "metal", tints: [0x5f6b5c, 0x6c7375, 0x57615a, 0x7f8583], roof: "metal", roofTints: [0x7d8183, 0x6d7270, 0x8d8f8c], window: STRIP, frames: [0x55585c], dressing: 0x7f8486, lintel: "none", chimney: 0, gutter: 0x55585c },
  stoneBarn: { wall: "stoneRubble", tints: [0x77736a, 0x827e73, 0x6d6b64], roof: "slate", roofTints: SLATE, window: COTTAGE, frames: [0x4a4a46, 0x5b4030], dressing: 0x7f7b71, lintel: "slab", chimney: 0, gutter: 0x2a2b2d },
  shed: { wall: "brickSmooth", tints: [0x99604b, 0xb0aa9d, 0xa88a68], roof: "felt", roofTints: [0x4d4e51], window: MODERN, frames: WHITE, dressing: 0xb0a898, lintel: "none", chimney: 0, gutter: 0x2b2b2d },
  caravan: { wall: "metal", tints: [0xd9d6c8, 0xcfd3c8, 0xe2dfd4, 0xc9c3ae], roof: "metal", roofTints: [0xb9b8b0, 0xa8aaa6], window: { ...WIDE, w: 1.4, h: 0.95, sill: 0.95 }, frames: WHITE, dressing: 0xd9d6c8, lintel: "none", chimney: 0, gutter: 0xc9c8c0 },
};

/** How a region's places are built: mixes of styles by weight, and where each holds (the first area that has the place). */
export type BuildingMix = Partial<Record<StyleName, number>>;
export type RegionBuilding = {
  mixes: Record<string, BuildingMix>;
  /** A circle (x, z, r) or a rectangle, and the mix in it. */
  areas: ({ mix: string } & ({ x: number; z: number; r: number } | { x0: number; x1: number; z0: number; z1: number }))[];
  base: string;
  /** Barns and outbuildings of stone rather than metal: the share. */
  stoneBarns?: number;
};

export type HouseStyle = Omit<Spec, "tints" | "upper" | "roofTints" | "frames" | "hip" | "bay" | "chimney"> & {
  name: StyleName;
  tint: number;
  upper?: { wall: SkinName; tint: number };
  roofTint: number;
  frame: number;
  hip: boolean;
  bay: boolean;
  chimney: boolean;
  /** A shop's front on the ground floor of its front wall: the fascia's colour. */
  shop?: number;
};

/** A number from 0 to 1 for two whole numbers and a salt, the same every time. */
export function lot(a: number, b: number, salt: number): number {
  let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b) ^ Math.imul(salt, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
const ofId = (id: number, salt: number) => lot(id, Math.floor(id / 4294967296), salt);

function draw(mix: BuildingMix, t: number): StyleName {
  const list = Object.entries(mix) as [StyleName, number][];
  let left = t * list.reduce((s, [, w]) => s + w, 0);
  for (const [name, w] of list) if ((left -= w) < 0) return name;
  return list[list.length - 1][0];
}

const ESTATE = 130; // metres: about how far one builder's houses run
/** The estate a place is in: the nearest of a scatter of centres, one to a cell. */
function estateOf(x: number, z: number): [number, number] {
  const cx = Math.floor(x / ESTATE), cz = Math.floor(z / ESTATE);
  let best: [number, number] = [cx, cz], d = Infinity;
  for (let i = cx - 1; i <= cx + 1; i++)
    for (let j = cz - 1; j <= cz + 1; j++) {
      const e = Math.hypot((i + lot(i, j, 21)) * ESTATE - x, (j + lot(i, j, 22)) * ESTATE - z);
      if (e < d) (d = e), (best = [i, j]);
    }
  return best;
}

const KINDS: [RegExp, (b: Building, area: number, t: number, r: RegionBuilding) => StyleName | undefined][] = [
  [/^static_caravan$|^caravan/, () => "caravan"],
  [/^(garage|garages|shed|hut|carport|outbuilding|service|toilets|kiosk|bungalow_garage)$/, () => "shed"],
  [/^(farm_auxiliary|barn|cowshed|stable|sty|greenhouse|agricultural)$/, (_b, area, t, r) => (area < 260 && t < (r.stoneBarns ?? 0) ? "stoneBarn" : "barn")],
  [/^(industrial|warehouse|hangar|manufacture|storage_tank|factory)$/, (_b, area, t) => (area < 500 && t < 0.4 ? "civicBrick" : "industrial")],
  [/^(church|chapel|cathedral|monastery|ruins|castle)$/, () => "civicStone"],
  [/^(school|college|university|hospital|public|civic|government|fire_station|train_station|sports_centre|community_centre)$/, (_b, _a, t) => (t < 0.3 ? "modernCity" : "civicBrick")],
  [/^(office|supermarket|commercial)$/, (_b, area, t) => (area < 220 ? undefined : t < 0.35 ? "concreteCity" : t < 0.85 ? "modernCity" : "victorianCity")],
  [/^(apartments|dormitory|hotel)$/, (_b, area, t) => (area < 260 ? undefined : t < 0.75 ? "modernCity" : "concreteCity")],
];

const DEFAULT: RegionBuilding = { mixes: { all: { gritstone: 3, rubble: 2, pebbledash: 3, whiteRender: 4 } }, areas: [], base: "all" };
const SHOP_COLOURS = [0x1f4a38, 0x6b1f24, 0x1d2f4d, 0x22252a, 0x2b5560, 0x7a2f1d, 0x3b2a4a, 0xe4e0d4, 0x8a6a1f];
const BIG_ROOF = 420; // square metres: past this a building in a town has a flat roof, not a house's pitched one

const known = new WeakMap<Building, HouseStyle>();
/** What `b` is built of (the same every time, on web and native). */
export function styleOf(b: Building, given?: RegionBuilding): HouseStyle {
  const had = given ? undefined : known.get(b);
  if (had) return had;
  const home = homeOf(b.region); // (a joined region's streets as they are on its own map: its look, and its own metres)
  const places = given ?? home.region.look?.building ?? DEFAULT;
  const n = b.points.length / 2;
  let area = 0, x = 0, z = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += b.points[i * 2] * b.points[j * 2 + 1] - b.points[j * 2] * b.points[i * 2 + 1];
    x += b.points[i * 2] / n;
    z += b.points[i * 2 + 1] / n;
  }
  area = Math.abs(area) / 2;
  x -= home.x;
  z -= home.z;
  // a house of a row (its id is the row's times 100, and its number: terraces.ts): what the row is, it is
  const row = b.ridge ? Math.trunc(b.id / 100) : b.id;
  const t = ofId(row, 11), mine = (salt: number) => ofId(b.id, salt), rows = (salt: number) => ofId(row, salt);
  const place = places.areas.find((a) => ("r" in a ? Math.hypot(a.x - x, a.z - z) < a.r : x >= a.x0 && x < a.x1 && z >= a.z0 && z < a.z1));
  const mix = places.mixes[place?.mix ?? places.base] ?? places.mixes[places.base];
  const kind = b.kind ?? "";
  const tall = b.top - (b.floor ?? b.base);
  let name = KINDS.find(([k]) => k.test(kind))?.[1](b, area, t, places);
  if (!name && kind === "yes" && area < 26 && !b.door) name = "shed";
  if (!name && area > BIG_ROOF * 2 && !b.ridge) name = tall < 9 && t < 0.45 ? "industrial" : t < 0.7 ? "modernCity" : "concreteCity";
  if (!name) {
    const [ex, ez] = estateOf(x, z);
    // three in four as their estate is; the rest their own
    name = draw(mix, rows(12) < 0.75 ? lot(ex, ez, 23) : rows(13));
    if (kind === "bungalow" || (tall < 5.2 && area < 260 && area > 70 && !b.ridge && /^(postwar|buffEstate|modern|interwar|interwarBrick|council)$/.test(name))) name = mine(14) < 0.5 ? "bungalow" : name;
  }
  const spec = STYLES[name];
  const pick = <T>(list: T[], u: number) => list[Math.min(list.length - 1, Math.floor(u * list.length))];
  const { tints, upper, roofTints, frames, hip, bay, chimney, ...rest } = spec;
  const house = area < 240 && tall > 4;
  const style: HouseStyle = {
    ...rest,
    name,
    tint: pick(tints, spec.rowTint ? rows(15) : mine(15)),
    ...(upper && tall > 5.5 ? { upper: { wall: upper.wall, tint: pick(upper.tints, mine(16)) } } : {}),
    roofTint: pick(roofTints, b.ridge ? rows(17) : mine(17)),
    frame: pick(frames, mine(18)),
    hip: !b.ridge && house && rows(19) < (hip ?? 0),
    bay: house && rows(20) < (bay ?? 0),
    chimney: house && mine(24) < chimney,
    flat: spec.flat || (area > BIG_ROOF && /City$/.test(name)) || undefined,
  };
  // (in a town's middle, most of what has a door on the street has a shop below)
  if (isShop(b) || (place?.mix === "centre" && /City$/.test(name) && mine(26) < 0.75)) style.shop = pick(SHOP_COLOURS, mine(25));
  if (!given) known.set(b, style);
  return style;
}

const SHOP_KINDS = /^(retail|shop|commercial|supermarket|pub|restaurant|kiosk)$/;
/** Whether its ground floor has a shop's front: a shop by its kind or its name. */
export const isShop = (b: Building): boolean => SHOP_KINDS.test(b.kind ?? "") || (!!b.name && /\b(siop|shop|stores?|caffi|caf[eé]|post office|swyddfa'?r post|emporium|bakery|butchers?|chemist|pharmacy|bank)\b/i.test(b.name));
