import { expect, test } from "vitest";
import { GRAPHICS_KEY, PRESETS, PRESET_NAMES, fallBackToClassic, graphicsWanted, lighterThan, parseGraphics, phoneStartOnce, presetOf, renderScale, startingPreset, startedWell, startingGraphics, takeFallbackNote, unfinishedStart, withPreset } from "./graphics";

test("five presets from ultra low to ultra, each a full set of settings", () => {
  expect(PRESET_NAMES).toEqual(["ultra low", "low", "medium", "high", "ultra"]);
  for (const name of PRESET_NAMES) expect(Object.keys(PRESETS[name]).sort()).toEqual(Object.keys(PRESETS.high).sort());
});

test("the presets climb: each asks no less of the computer than the one below", () => {
  const rank = { off: 0, plain: 0, detail: 1, photos: 2, low: 1, medium: 2, high: 3, ultra: 4, standard: 0 } as Record<string, number>;
  for (let i = 1; i < PRESET_NAMES.length; i++) {
    const a = PRESETS[PRESET_NAMES[i - 1]];
    const b = PRESETS[PRESET_NAMES[i]];
    expect(b.resolution).toBeGreaterThanOrEqual(a.resolution);
    expect(b.distance).toBeGreaterThanOrEqual(a.distance);
    expect(b.antialias).toBeGreaterThanOrEqual(a.antialias);
    expect(b.rooms).toBeGreaterThanOrEqual(a.rooms);
    expect(rank[b.shadows]).toBeGreaterThanOrEqual(rank[a.shadows]);
    expect(rank[b.surfaces]).toBeGreaterThanOrEqual(rank[a.surfaces]);
  }
  expect(PRESETS["ultra low"].shadows).toBe("off");
  expect(PRESETS.ultra.surfaces).toBe("photos");
});

test("settings that match a preset are named after it; anything else is custom", () => {
  expect(presetOf(PRESETS.medium)).toBe("medium");
  expect(presetOf({ ...PRESETS.medium, bloom: !PRESETS.medium.bloom })).toBe("custom");
});

test("saved settings are read back; nonsense falls back to high", () => {
  expect(parseGraphics(JSON.stringify(PRESETS.low))).toEqual(PRESETS.low);
  expect(parseGraphics("nope")).toEqual(PRESETS.high);
  const odd = parseGraphics(JSON.stringify({ ...PRESETS.low, resolution: 9, shadows: "max", rooms: -3 }));
  expect(odd.resolution).toBeLessThanOrEqual(1.25);
  expect(odd.shadows).toBe(PRESETS.high.shadows);
  expect(odd.rooms).toBe(0);
});

test("the graphics can be read anywhere in the page (and default to high where there's no storage)", () => {
  expect(GRAPHICS_KEY).toBe("ardudwy-graphics");
  expect(graphicsWanted()).toEqual(PRESETS.high);
});

test("a compatibility switch draws the scene directly, skipping the effects pass; off in every preset, kept when set", () => {
  for (const name of PRESET_NAMES) expect(PRESETS[name].direct).toBe(false);
  expect(parseGraphics(JSON.stringify({ ...PRESETS.high, direct: true })).direct).toBe(true);
  expect(parseGraphics(JSON.stringify({ ...PRESETS.high, direct: "yes" })).direct).toBe(false);
});

test("a console or a low-memory device starts on ultra low; anything else on high", () => {
  const xbox = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox Series X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0";
  const pc = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0";
  expect(startingPreset(xbox, 8)).toBe("ultra low");
  expect(startingPreset(pc, 2)).toBe("ultra low");
  expect(startingPreset(pc, 4)).toBe("low");
  expect(startingPreset(pc, 8)).toBe("high");
  expect(startingPreset(pc, undefined)).toBe("high");
});

test("after the graphics run out of memory, the next start is one preset lighter (never below ultra low)", () => {
  expect(lighterThan(PRESETS.ultra)).toEqual(PRESETS.high);
  expect(lighterThan(PRESETS.high)).toEqual(PRESETS.medium);
  expect(lighterThan(PRESETS["ultra low"])).toEqual(PRESETS["ultra low"]);
  // custom settings drop to the preset below the heaviest one they don't exceed... simply: the first preset lighter in shadows or surfaces
  const custom = { ...PRESETS.high, rooms: 3 };
  const l = lighterThan(custom);
  expect(l.shadows).toBe(PRESETS.medium.shadows); // medium's...
  expect(l.rooms).toBe(Math.min(3, PRESETS.medium.rooms)); // ...but never more than you had
});

test("phones start on ultra low and tablets on low, whatever they say about memory", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  const pixel = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
  const tab = "Mozilla/5.0 (Linux; Android 15; SM-X910) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
  const ipad = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
  expect(startingPreset(iphone, undefined)).toBe("ultra low");
  expect(startingPreset(pixel, 8)).toBe("ultra low");
  expect(startingPreset(tab, 8)).toBe("low");
  expect(startingPreset(ipad, undefined, 5)).toBe("low");
  expect(startingPreset(ipad, undefined, 0)).toBe("high"); // a real Mac
});

test("lighter than custom settings is never heavier in any of them, and keeps direct rendering", () => {
  const custom = { ...PRESETS.ultra, resolution: 0.5, distance: 0.6, rooms: 0, bloom: false, direct: true };
  const l = lighterThan(custom);
  expect(l.resolution).toBeLessThanOrEqual(0.5);
  expect(l.distance).toBeLessThanOrEqual(0.6);
  expect(l.rooms).toBe(0);
  expect(l.bloom).toBe(false);
  expect(l.direct).toBe(true);
});

test("nothing is lighter than ultra low, with or without direct rendering (so a lost GPU there stops, not reloads for ever)", () => {
  for (const g of [PRESETS["ultra low"], { ...PRESETS["ultra low"], direct: true }]) {
    const l = lighterThan(g);
    for (const k of Object.keys(g) as (keyof typeof g)[]) expect(l[k]).toBe(g[k]);
  }
});

test("a frame rate limit (30 or 60, else none): off in every preset, kept when set, and not what makes a preset custom", () => {
  for (const name of PRESET_NAMES) expect(PRESETS[name].frameCap).toBe(0);
  expect(parseGraphics(JSON.stringify({ ...PRESETS.high, frameCap: 30 })).frameCap).toBe(30);
  expect(parseGraphics(JSON.stringify({ ...PRESETS.high, frameCap: 45 })).frameCap).toBe(0);
  expect(presetOf({ ...PRESETS.medium, frameCap: 30 })).toBe("medium");
  expect(lighterThan({ ...PRESETS.high, frameCap: 30 }).frameCap).toBe(30);
});

test("the rendering engine: Classic unless ERYRI is saved, kept whatever the preset", () => {
  expect(parseGraphics(null).engine).toBe("classic");
  expect(parseGraphics(JSON.stringify({ ...PRESETS.high, engine: "eryri" })).engine).toBe("eryri");
  expect(parseGraphics(JSON.stringify({ ...PRESETS.high, engine: "unreal" })).engine).toBe("classic");
  for (const name of PRESET_NAMES) expect(PRESETS[name].engine).toBe("classic");
  // (not part of a preset, as the frame rate limit isn't: high on ERYRI is still high)
  expect(presetOf({ ...PRESETS.high, engine: "eryri" })).toBe("high");
});

test("out of graphics memory on ERYRI, the first step down is back to Classic, the rest as it was", () => {
  const g = { ...PRESETS.ultra, engine: "eryri" as const };
  expect(lighterThan(g)).toEqual({ ...g, engine: "classic" });
  expect(lighterThan(PRESETS.ultra).engine).toBe("classic"); // (and on Classic, a preset down as before)
  expect(presetOf(lighterThan(PRESETS.ultra))).toBe("high");
});

test("ERYRI failing to start: saved back on Classic, and the reason told once on the next start", () => {
  const local = new Map<string, string>(), session = new Map<string, string>();
  const store = (m: Map<string, string>) => ({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  local.set(GRAPHICS_KEY, JSON.stringify({ ...PRESETS.ultra, engine: "eryri" }));
  const back = fallBackToClassic(store(local), store(session), "a scan wouldn't load");
  expect(back).toEqual({ ...PRESETS.ultra, engine: "classic" });
  expect(parseGraphics(local.get(GRAPHICS_KEY)!).engine).toBe("classic");
  expect(takeFallbackNote(store(session))).toBe("a scan wouldn't load");
  expect(takeFallbackNote(store(session)), "told once").toBeUndefined();
});

test("ERYRI's own settings: scan size, ground cover and detailed trees, set by the presets and read back", () => {
  expect(PRESETS["ultra low"]).toMatchObject({ eryriTextures: 4, eryriGrass: "off", eryriTrees: 0 });
  expect(PRESETS.medium).toMatchObject({ eryriTextures: 2, eryriGrass: "standard", eryriTrees: 310 });
  expect(PRESETS.ultra).toMatchObject({ eryriTextures: 1, eryriGrass: "dense", eryriTrees: 500 });
  const g = parseGraphics(JSON.stringify({ ...PRESETS.high, eryriTextures: 4, eryriGrass: "off", eryriTrees: 0 }));
  expect(g).toMatchObject({ eryriTextures: 4, eryriGrass: "off", eryriTrees: 0 });
  expect(presetOf(g)).toBe("custom");
  expect(parseGraphics(JSON.stringify({ ...PRESETS.high, eryriTextures: 3, eryriGrass: "jungle", eryriTrees: 9000 }))).toMatchObject({ eryriTextures: 1, eryriGrass: "standard", eryriTrees: 310 });
  // (a lighter preset never asks more of them than these settings did)
  expect(lighterThan({ ...PRESETS.high, eryriTextures: 4 }).eryriTextures).toBe(4);
});

test("choosing a preset keeps the renderer, the frame rate limit and adaptive resolution", () => {
  const mine = { ...PRESETS.high, engine: "eryri" as const, frameCap: 30 as const, adaptive: true };
  expect(withPreset(mine, "low")).toEqual({ ...PRESETS.low, engine: "eryri", frameCap: 30, adaptive: true });
});

test("a preset saved before ERYRI had settings of its own is still that preset", () => {
  for (const name of PRESET_NAMES) {
    const { eryriTextures: _t, eryriGrass: _g, eryriTrees: _n, ...old } = PRESETS[name];
    expect(presetOf(parseGraphics(JSON.stringify(old)))).toBe(name);
  }
});

// --- what a phone or tablet starts on ---
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const PIXEL = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

test("a phone or tablet starts sharp, on the real materials, with no more of the world loaded than its preset has", () => {
  for (const [ua, touch, preset] of [[IPHONE, 5, "ultra low"], [PIXEL, 5, "ultra low"], [IPAD, 5, "low"]] as const) {
    const g = startingGraphics(ua, undefined, touch);
    expect(g).toMatchObject({ resolution: 1, surfaces: "photos", antialias: 2, skyLight: true, adaptive: true });
    // (what costs memory: how much is drawn, shadow maps, rooms, trees)
    const { distance, shadows, rooms, trees, bloom } = PRESETS[preset];
    expect(g).toMatchObject({ distance, shadows, rooms, trees, bloom });
  }
});

test("a phone with 2 GB of memory or less stays on ultra low, and a computer starts on its preset as it is", () => {
  expect(startingGraphics(PIXEL, 2, 5)).toEqual(PRESETS["ultra low"]);
  expect(startingGraphics(MAC, 8, 0)).toEqual(PRESETS.high);
  expect(startingGraphics(MAC, 4, 0)).toEqual(PRESETS.low);
});

test("out of graphics memory on what a phone starts on, the next step down is ultra low", () => {
  expect(presetOf(lighterThan(startingGraphics(IPHONE, undefined, 5)))).toBe("ultra low");
});

test("a phone whose page is killed twice running before it's played a minute is put on ultra low, and kept there", () => {
  const kept = new Map<string, string>();
  const local = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  const start = () => unfinishedStart(local, IPHONE, 5);
  expect(start()).toBe(false);
  expect(start(), "killed once").toBe(false);
  expect(kept.has(GRAPHICS_KEY)).toBe(false);
  expect(start(), "killed twice").toBe(true);
  expect(presetOf(parseGraphics(kept.get(GRAPHICS_KEY)!))).toBe("ultra low");
  expect(start(), "said once").toBe(false);
});

test("a start that went well, or settings of your own, or a computer, is never put on ultra low", () => {
  const store = (m: Map<string, string>) => ({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  const well = new Map<string, string>();
  for (let i = 0; i < 5; i++) {
    expect(unfinishedStart(store(well), IPHONE, 5)).toBe(false);
    startedWell(store(well));
  }
  expect(well.size).toBe(0);
  const own = new Map([[GRAPHICS_KEY, JSON.stringify(PRESETS.medium)]]);
  for (let i = 0; i < 5; i++) expect(unfinishedStart(store(own), IPHONE, 5)).toBe(false);
  expect(presetOf(parseGraphics(own.get(GRAPHICS_KEY)!))).toBe("medium");
  const mac = new Map<string, string>();
  for (let i = 0; i < 5; i++) expect(unfinishedStart(store(mac), MAC, 0)).toBe(false);
  expect(mac.size).toBe(0);
});

test("the preset an earlier version saved on a phone by itself gives way once to what phones start on now", () => {
  const store = (m: Map<string, string>) => ({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  const wanted = (m: Map<string, string>, ua: string) => (m.has(GRAPHICS_KEY) ? parseGraphics(m.get(GRAPHICS_KEY)!) : startingGraphics(ua, undefined, 5));
  const phone = new Map([[GRAPHICS_KEY, JSON.stringify(PRESETS["ultra low"])]]);
  phoneStartOnce(store(phone), IPHONE, 5);
  expect(wanted(phone, IPHONE)).toEqual(startingGraphics(IPHONE, undefined, 5));
  // picked in the menu after that, it stays
  phone.set(GRAPHICS_KEY, JSON.stringify(PRESETS["ultra low"]));
  phoneStartOnce(store(phone), IPHONE, 5);
  expect(presetOf(wanted(phone, IPHONE))).toBe("ultra low");
  // ...as it does on a phone that never had the old version
  const fresh = new Map<string, string>();
  phoneStartOnce(store(fresh), IPHONE, 5);
  fresh.set(GRAPHICS_KEY, JSON.stringify(PRESETS["ultra low"]));
  phoneStartOnce(store(fresh), IPHONE, 5);
  expect(presetOf(wanted(fresh, IPHONE))).toBe("ultra low");
  // a frame rate limit set on top is kept
  const capped = new Map([[GRAPHICS_KEY, JSON.stringify({ ...PRESETS.low, frameCap: 30 })]]);
  phoneStartOnce(store(capped), IPAD, 5);
  expect(wanted(capped, IPAD)).toEqual({ ...startingGraphics(IPAD, undefined, 5), frameCap: 30 });
});

test("settings of your own, and a computer's, are left as they were", () => {
  for (const [ua, touch, g] of [[IPHONE, 5, PRESETS.medium], [IPHONE, 5, { ...PRESETS["ultra low"], distance: 1 }], [MAC, 0, PRESETS["ultra low"]]] as const) {
    const m = new Map([[GRAPHICS_KEY, JSON.stringify(g)]]);
    phoneStartOnce({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }, ua, touch);
    expect(parseGraphics(m.get(GRAPHICS_KEY)!)).toEqual(g);
  }
});

test("the game's drawn at the screen's resolution up to 1080p, whichever way up the screen is", () => {
  expect(renderScale(1920, 1080, 1)).toBe(1);
  expect(renderScale(1920, 1080, 2)).toBe(1);
  expect(renderScale(1280, 720, 1)).toBe(1); // (never finer than the screen)
  const across = renderScale(844, 390, 3), upright = renderScale(390, 844, 3);
  expect(844 * across).toBeCloseTo(1920);
  expect(upright).toBe(across); // (upright, it was held to 1080 pixels tall: 499 x 1080)
});

test("a phone the version of 25 December crashed, and so put on ultra low, gets the sharp start again", () => {
  const kept = new Map([[GRAPHICS_KEY, JSON.stringify(PRESETS["ultra low"])], ["ardudwy-graphics-phones", "1"]]);
  const local = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  phoneStartOnce(local, IPHONE, 5);
  expect(kept.has(GRAPHICS_KEY)).toBe(false);
});
