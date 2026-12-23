import { expect, test } from "vitest";
import { GRAPHICS_KEY, PRESETS, PRESET_NAMES, fallBackToClassic, graphicsWanted, lighterThan, parseGraphics, presetOf, startingPreset, takeFallbackNote, withPreset } from "./graphics";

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
