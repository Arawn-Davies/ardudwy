/**
 * Graphics settings: five presets from ultra low to ultra,
 * and every setting adjustable on its own (which makes the preset "custom").
 * Kept in the browser between visits.
 */

export type Shadows = "off" | "low" | "medium" | "high" | "ultra";
export type Surfaces = "plain" | "detail" | "photos";
/** The renderer: Classic, or ERYRI (experimental: scanned materials, ground cover, weather-driven sky; docs/eryri.md). */
export type Engine = "classic" | "eryri";

export type Graphics = {
  /** Share of the screen's resolution the game renders at, 0.5 to 1.25 (above 1 is sharper than the screen). */
  resolution: number;
  /** How far buildings, trees and roads are drawn, times the usual: 0.5 to 1.5. */
  distance: number;
  shadows: Shadows;
  /** Surfaces: plain colour, made-up detail, or photographed materials. Needs a reload. */
  surfaces: Surfaces;
  /** Smoothing of jagged edges: 0 (off), 2 or 4 samples. */
  antialias: 0 | 2 | 4;
  /** The glow round lamps, lit windows and headlights at night. */
  bloom: boolean;
  /** The world lit by the sky itself (reflections, softer light). */
  skyLight: boolean;
  /** How many of the nearest buildings have furnished rooms you can see through the windows. */
  rooms: number;
  /** Tree crowns: standard or high detail. Needs a reload. */
  trees: "standard" | "high";
  /** Compatibility: draw the scene straight to the screen, skipping the effects pass (no glow, single-sample edges). */
  direct: boolean;
  /** Frames drawn a second at most: 30 or 60, or 0 for as many as the screen shows. Steadier than a rate that wanders. */
  frameCap: 0 | 30 | 60;
  adaptive?: boolean;
  /** Which renderer draws the world. Needs a reload; not part of a preset (as the frame rate limit isn't). */
  engine: Engine;
  /** ERYRI: its scans loaded at full size, half or a quarter (1, 2 or 4): graphics memory. Needs a reload. */
  eryriTextures: 1 | 2 | 4;
  /** ERYRI: the grass and flowers round you. Needs a reload. */
  eryriGrass: "off" | "standard" | "dense";
  /** ERYRI: how near trees and bushes are drawn in branches and leaves, metres (0 never). Needs a reload. */
  eryriTrees: 0 | 310 | 500;
};

export const PRESET_NAMES = ["ultra low", "low", "medium", "high", "ultra"] as const;
export type PresetName = (typeof PRESET_NAMES)[number];

export const PRESETS: Record<PresetName, Graphics> = {
  "ultra low": { resolution: 0.5, distance: 0.5, shadows: "off", surfaces: "plain", antialias: 0, bloom: false, skyLight: false, rooms: 0, trees: "standard", direct: false, frameCap: 0, engine: "classic", eryriTextures: 4, eryriGrass: "off", eryriTrees: 0 },
  low: { resolution: 0.75, distance: 0.75, shadows: "off", surfaces: "detail", antialias: 0, bloom: false, skyLight: false, rooms: 0, trees: "standard", direct: false, frameCap: 0, engine: "classic", eryriTextures: 4, eryriGrass: "off", eryriTrees: 0 },
  medium: { resolution: 1, distance: 1, shadows: "low", surfaces: "detail", antialias: 2, bloom: true, skyLight: true, rooms: 6, trees: "standard", direct: false, frameCap: 0, engine: "classic", eryriTextures: 2, eryriGrass: "standard", eryriTrees: 310 },
  high: { resolution: 1, distance: 1, shadows: "medium", surfaces: "photos", antialias: 4, bloom: true, skyLight: true, rooms: 12, trees: "standard", direct: false, frameCap: 0, engine: "classic", eryriTextures: 1, eryriGrass: "standard", eryriTrees: 310 },
  ultra: { resolution: 1.25, distance: 1.5, shadows: "ultra", surfaces: "photos", antialias: 4, bloom: true, skyLight: true, rooms: 20, trees: "high", direct: false, frameCap: 0, engine: "classic", eryriTextures: 1, eryriGrass: "dense", eryriTrees: 500 },
};

/** Shadow map size in pixels for each shadow setting. */
export const SHADOW_SIZE: Record<Shadows, number> = { off: 0, low: 1024, medium: 2048, high: 3072, ultra: 4096 };

export const GRAPHICS_KEY = "ardudwy-graphics";

/** The preset these settings match, or "custom". */
export function presetOf(g: Graphics): PresetName | "custom" {
  for (const name of PRESET_NAMES) {
    const p = PRESETS[name];
    // (the frame rate limit is kept whatever the preset: it's not part of one)
    if ((Object.keys(p) as (keyof Graphics)[]).every((k) => k === "frameCap" || k === "engine" || p[k] === g[k])) return name;
  }
  return "custom";
}

/** `g` put on a preset: what's no part of one (the renderer, the frame rate limit, adaptive resolution) stays as it was. */
export function withPreset(g: Graphics, name: PresetName): Graphics {
  return { ...PRESETS[name], engine: g.engine, frameCap: g.frameCap, ...(g.adaptive ? { adaptive: true } : {}) };
}

const clamp = (v: unknown, lo: number, hi: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

export function parseGraphics(text: string | null): Graphics {
  const d = PRESETS.high;
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(text ?? "") as Record<string, unknown>;
    if (!o || typeof o !== "object") return { ...d };
  } catch {
    return { ...d };
  }
  const pick = <T extends string>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback);
  const g: Graphics = {
    resolution: clamp(o.resolution, 0.5, 1.25, d.resolution),
    distance: clamp(o.distance, 0.5, 1.5, d.distance),
    shadows: pick(o.shadows, ["off", "low", "medium", "high", "ultra"] as const, d.shadows),
    surfaces: pick(o.surfaces, ["plain", "detail", "photos"] as const, d.surfaces),
    antialias: o.antialias === 0 || o.antialias === 2 || o.antialias === 4 ? o.antialias : d.antialias,
    bloom: typeof o.bloom === "boolean" ? o.bloom : d.bloom,
    skyLight: typeof o.skyLight === "boolean" ? o.skyLight : d.skyLight,
    rooms: Math.round(clamp(o.rooms, 0, 20, d.rooms)),
    trees: pick(o.trees, ["standard", "high"] as const, d.trees),
    direct: typeof o.direct === "boolean" ? o.direct : false,
    ...(o.adaptive === true ? { adaptive: true } : {}),
    frameCap: o.frameCap === 30 || o.frameCap === 60 ? o.frameCap : 0,
    engine: o.engine === "eryri" ? "eryri" : "classic",
    eryriTextures: o.eryriTextures === 1 || o.eryriTextures === 2 || o.eryriTextures === 4 ? o.eryriTextures : d.eryriTextures,
    eryriGrass: pick(o.eryriGrass, ["off", "standard", "dense"] as const, d.eryriGrass),
    eryriTrees: o.eryriTrees === 0 || o.eryriTrees === 310 || o.eryriTrees === 500 ? o.eryriTrees : d.eryriTrees,
  };
  if (o.eryriTextures !== undefined || o.eryriGrass !== undefined || o.eryriTrees !== undefined) return g;
  // (saved before ERYRI had settings of its own: those of the preset the rest are)
  for (const name of PRESET_NAMES) {
    const { eryriTextures, eryriGrass, eryriTrees } = PRESETS[name];
    const was = { ...g, eryriTextures, eryriGrass, eryriTrees };
    if (presetOf(was) === name) return was;
  }
  return g;
}

/**
 * The preset to start on when nothing is saved: consoles (Edge on Xbox has a small share of graphics
 * memory) and phones start on ultra low, and tablets on low (Safari doesn't say how much memory there
 * is, so it's judged by the device); otherwise devices reporting 2 GB or less start on ultra low, 4 GB
 * on low, the rest on high. An iPad says it's a Mac, so `touchPoints` tells them apart.
 */
export function startingPreset(userAgent: string, deviceMemory: number | undefined, touchPoints = 0): PresetName {
  if (/xbox|playstation|nintendo/i.test(userAgent)) return "ultra low";
  if (/iphone|ipod|android.*mobile/i.test(userAgent)) return "ultra low";
  if (/ipad|android/i.test(userAgent) || (/macintosh/i.test(userAgent) && touchPoints > 1)) return "low";
  if (deviceMemory !== undefined && deviceMemory <= 2) return "ultra low";
  if (deviceMemory !== undefined && deviceMemory <= 4) return "low";
  return "high";
}

const handheld = (userAgent: string, touchPoints: number) =>
  /iphone|ipod|ipad|android/i.test(userAgent) || (/macintosh/i.test(userAgent) && touchPoints > 1);

/**
 * The settings to start on when nothing is saved: the starting preset, but a phone or tablet's drawn at the screen's
 * resolution (as on a computer, at most 1080p) and on the real materials. That costs about 25 MB of textures; how much
 * of the world there is, which is what fills a phone's memory, stays the preset's. The resolution comes down by itself
 * if the frame rate does.
 */
export function startingGraphics(userAgent: string, deviceMemory: number | undefined, touchPoints = 0): Graphics {
  const preset = PRESETS[startingPreset(userAgent, deviceMemory, touchPoints)];
  if (!handheld(userAgent, touchPoints) || (deviceMemory !== undefined && deviceMemory <= 2)) return { ...preset };
  return { ...preset, resolution: 1, surfaces: "photos", antialias: 2, skyLight: true, adaptive: true };
}

const PHONES_KEY = "ardudwy-graphics-phones-2"; // (2: the first sharp start was too much for an iPhone, which put itself back on ultra low)

/**
 * Earlier versions saved the starting preset as soon as the game opened, so a phone or tablet that's been here before
 * has it saved without anyone choosing it. Once on each: that preset gives way to startingGraphics (the renderer and the
 * frame rate limit, if set, kept). Anything else saved was chosen, as is the preset if it's picked again.
 */
export function phoneStartOnce(local: Store, userAgent: string, touchPoints = 0): void {
  if (!handheld(userAgent, touchPoints) || local.getItem(PHONES_KEY) !== null) return;
  local.setItem(PHONES_KEY, "1");
  const text = local.getItem(GRAPHICS_KEY);
  if (text === null) return;
  const { engine, frameCap, ...saved } = parseGraphics(text);
  if (presetOf({ ...saved, engine, frameCap }) !== startingPreset(userAgent, undefined, touchPoints)) return;
  if (engine === "classic" && !frameCap) local.removeItem(GRAPHICS_KEY);
  else local.setItem(GRAPHICS_KEY, JSON.stringify({ ...startingGraphics(userAgent, undefined, touchPoints), engine, frameCap }));
}

/** Pixels to a point the game's drawn at, before the resolution setting: the screen's own, up to 1080p either way up. */
export const renderScale = (width: number, height: number, devicePixels: number): number =>
  Math.min(devicePixels, 1920 / Math.max(width, height), 1080 / Math.min(width, height));

const STARTS_KEY = "ardudwy-unfinished-starts";

/**
 * A phone short of memory kills the page and says nothing to it (Safari), so each start on a phone or tablet is counted
 * until it's gone well (startedWell). Two that didn't, one after the other: ultra low is saved, and this is true, once.
 * Settings of your own are left alone.
 */
export function unfinishedStart(local: Store, userAgent: string, touchPoints = 0): boolean {
  if (!handheld(userAgent, touchPoints) || local.getItem(GRAPHICS_KEY) !== null) return false;
  const before = Number(local.getItem(STARTS_KEY)) || 0;
  if (before < 2) {
    local.setItem(STARTS_KEY, String(before + 1));
    return false;
  }
  local.setItem(GRAPHICS_KEY, JSON.stringify(PRESETS["ultra low"]));
  local.removeItem(STARTS_KEY);
  return true;
}

/** The game's been played a minute, or left by the player: the start before it wasn't one the phone killed. */
export function startedWell(local: Pick<Store, "removeItem">): void {
  local.removeItem(STARTS_KEY);
}

/** One preset lighter than these settings (a custom set counts as the heaviest preset it reaches). */
export function lighterThan(g: Graphics): Graphics {
  if (g.engine === "eryri") return { ...g, engine: "classic" }; // (ERYRI's scans first: the heaviest thing there is)
  const now = presetOf(g);
  let at: number;
  if (now !== "custom") at = PRESET_NAMES.indexOf(now);
  else {
    // the heaviest preset whose shadow map and surfaces these settings reach
    const order = { plain: 0, detail: 1, photos: 2 } as const;
    at = 0;
    PRESET_NAMES.forEach((name, i) => {
      const p = PRESETS[name];
      if (SHADOW_SIZE[g.shadows] >= SHADOW_SIZE[p.shadows] && order[g.surfaces] >= order[p.surfaces]) at = i;
    });
  }
  const p = PRESETS[PRESET_NAMES[Math.max(0, at - 1)]];
  // and never heavier than these settings in any one of them (a custom set at half resolution stays at
  // half), keeping direct rendering if it was needed
  return {
    ...p,
    resolution: Math.min(p.resolution, g.resolution),
    distance: Math.min(p.distance, g.distance),
    antialias: Math.min(p.antialias, g.antialias) as Graphics["antialias"],
    rooms: Math.min(p.rooms, g.rooms),
    bloom: p.bloom && g.bloom,
    skyLight: p.skyLight && g.skyLight,
    trees: g.trees === "standard" ? "standard" : p.trees,
    direct: p.direct || g.direct,
    frameCap: g.frameCap,
    engine: "classic",
    eryriTextures: Math.max(p.eryriTextures, g.eryriTextures) as Graphics["eryriTextures"],
    eryriGrass: g.eryriGrass === "off" || p.eryriGrass === "off" ? "off" : g.eryriGrass === "standard" ? "standard" : p.eryriGrass,
    eryriTrees: Math.min(p.eryriTrees, g.eryriTrees) as Graphics["eryriTrees"],
  };
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const FALLBACK_KEY = "ardudwy-eryri-fallback";

/** ERYRI couldn't start (`reason`): the settings saved back on Classic, and the reason kept to tell on the next start. */
export function fallBackToClassic(local: Store, session: Store, reason: string): Graphics {
  const g = { ...parseGraphics(local.getItem(GRAPHICS_KEY)), engine: "classic" as const };
  try {
    local.setItem(GRAPHICS_KEY, JSON.stringify(g));
    session.setItem(FALLBACK_KEY, reason);
  } catch {
    /* not kept */
  }
  return g;
}

/** Why ERYRI fell back to Classic last time, once (undefined if it didn't). */
export function takeFallbackNote(session: Store): string | undefined {
  const note = session.getItem(FALLBACK_KEY);
  if (note === null) return undefined;
  session.removeItem(FALLBACK_KEY);
  return note;
}

/** The graphics settings as saved, readable from anywhere (high where there's no storage). */
export function graphicsWanted(): Graphics {
  try {
    if (new URLSearchParams(globalThis.location?.search ?? "").has("plain")) return { ...PRESETS.high, surfaces: "plain" };
    const saved = globalThis.localStorage?.getItem(GRAPHICS_KEY) ?? null;
    if (saved === null && globalThis.navigator) {
      const nav = globalThis.navigator as Navigator & { deviceMemory?: number };
      return startingGraphics(nav.userAgent ?? "", nav.deviceMemory, nav.maxTouchPoints ?? 0);
    }
    return parseGraphics(saved);
  } catch {
    return { ...PRESETS.high };
  }
}
