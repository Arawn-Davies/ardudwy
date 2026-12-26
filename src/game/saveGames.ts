import { GOD_DEFAULTS, GOD_KEY, parseGod, type GodState } from "./god";
import { parseSave, saveKey, type SaveState } from "../save";
import { REGION_KEY } from "../region/active";
import type { MenuModel } from "../ui/menuModel";

type Mode = "Creative" | "Survival";
type Slot = { key: string; region: string; mode: Mode; manual: boolean; created: number };
/** `active`: the key of the game being played, in every region (each region had its own once: by region). */
type Index = { active: string | Record<string, string>; slots: Slot[] };
type Disk = { getItem(key: string): string | null; setItem(key: string, value: string): void };
const INDEX = "ardudwy-games-v1";
const CY = "gogledd-cymru", LE = "leicestershire";
const label = (r: string) => r === CY ? "Cymru" : "Leicestershire";

export function preset(mode: Mode): GodState {
  return mode === "Survival" ? { ...GOD_DEFAULTS } : {
    ...GOD_DEFAULTS, on: true, infiniteHealth: true, infiniteMoney: true, rapidFire: true,
    infiniteAmmo: true, carPower: 6, noCarDamage: true, infiniteNitrous: true, infiniteFuel: true,
  };
}

// Finite for JSON, transactions and travel. Creative spending never draws
// on the ordinary balance, which returns when the switch is turned off.
export function gameWallet(initial: number, rules: () => GodState) {
  let balance = initial;
  const unlimited = () => rules().on && rules().infiniteMoney;
  return {
    get cash() { return unlimited() ? 999999 : balance; },
    set cash(n: number) { if (!unlimited()) balance = n; },
    balance: () => balance,
    restore(n: number) { balance = n; },
  };
}

/** Each running game owns its autosave. Loading a manual save starts a
 * fresh autosave, so the next two-second tick cannot erase the snapshot. */
export function saveGames(region: string, disk: Disk) {
  function read(): Index {
    const raw = disk.getItem(INDEX);
    if (!raw) return { active: {}, slots: [] };
    const j = JSON.parse(raw) as Index;
    if (!j || (typeof j.active !== "string" && (typeof j.active !== "object" || !j.active)) || !Array.isArray(j.slots) || !j.slots.every(s => s && typeof s.key === "string" &&
      /^ardudwy[.]game[.]\d+$/.test(s.key) && (s.region === CY || s.region === LE) &&
      (s.mode === "Creative" || s.mode === "Survival"))) throw new Error("Invalid game list");
    return j;
  }
  function write(key: string, text: string) {
    disk.setItem(key, text);
    if (disk.getItem(key) !== text) throw new Error("Save failed");
  }
  let index: Index, readable = true;
  try { index = read(); } catch { index = { active: {}, slots: [] }; readable = false; }
  const running = (k: string | undefined) => index.slots.find(s => s.key === k && !s.manual);
  const legacy = [CY, LE].map(saveKey);
  // The one game, whichever region this is. The first time after each region
  // had its own, the region opened supplies it; the other's stays in the list.
  function choose(): string {
    const { active } = index;
    if (typeof active === "string" && (running(active) || legacy.includes(active))) return active;
    const was = typeof active === "string" ? {} : active;
    for (const r of [region, region === CY ? LE : CY]) {
      if (running(was[r])) return was[r];
      if (parseSave(disk.getItem(saveKey(r)))) return saveKey(r);
    }
    return saveKey(CY);
  }
  const key = choose();
  const active = running(key);
  if (readable && index.active !== key) {
    try { write(INDEX, JSON.stringify({ ...index, active: key })); } catch { /* read-only storage */ }
  }
  /** The region a game is in: as saved, or for an older save, whose it was. */
  const regionOf = (k: string, s: SaveState, slot?: Slot) => s.region ?? slot?.region ?? (k === saveKey(LE) ? LE : CY);
  const initial = disk.getItem(key);
  const settings = disk.getItem(key + ".god") ?? (active ? null : disk.getItem(GOD_KEY));
  const rules = settings ? parseGod(settings) : preset(active?.mode ?? (initial ? "Survival" : "Creative"));
  // Record the preset before the first autosave so a second launch sees
  // the same rules. Older saves without a preset retain their old rules.
  if (!initial && !settings) {
    try { disk.setItem(key + ".god", JSON.stringify(rules)); } catch { /* read-only storage */ }
  }
  const mode = active?.mode ?? (rules.on ? "Creative" : "Survival");
  function create(r: string, m: Mode, manual: boolean, state: string | null, god: GodState) {
    if (r !== CY && r !== LE) throw new Error("Unknown region");
    const j = read();
    const now = Date.now();
    let id = now;
    while (j.slots.some(s => s.key === "ardudwy.game." + id)) ++id;
    const slot = { key: "ardudwy.game." + id, region: r, mode: m, manual, created: now };
    if (state) write(slot.key, state);
    write(slot.key + ".god", JSON.stringify(god));
    j.slots.unshift(slot);
    if (!manual) j.active = slot.key;
    write(INDEX, JSON.stringify(j));
    if (!manual) write(REGION_KEY, r);
    return slot;
  }
  function list(): Slot[] {
    const slots = read().slots.flatMap(s => {
      const state = parseSave(disk.getItem(s.key));
      return state ? [{ ...s, region: regionOf(s.key, state, s) }] : [];
    });
    for (const k of legacy) {
      const state = parseSave(disk.getItem(k));
      if (state) {
        const legacy = parseGod(disk.getItem(k + ".god") ?? disk.getItem(GOD_KEY));
        slots.push({ key: k, region: regionOf(k, state), mode: legacy.on ? "Creative" : "Survival", manual: false, created: 0 });
      }
    }
    return slots;
  }
  return {
    key, rules, mode, list,
    /** The game to carry on with, and the region it's in; undefined for a new one. */
    current(): (SaveState & { region: string }) | undefined {
      const s = parseSave(disk.getItem(key));
      return s && { ...s, region: regionOf(key, s, active) };
    },
    /** Keep the game (its state names the region it's in); throws if it can't be. */
    keep(state: string) {
      disk.setItem(key, state);
      if (disk.getItem(REGION_KEY) !== region) disk.setItem(REGION_KEY, region);
    },
    keepGod: (g: GodState) => disk.setItem(key + ".god", JSON.stringify(g)),
    start: (r: string, m: Mode) => {
      if (m === "Survival" && r !== LE) throw new Error("Survival starts in Leicestershire");
      return create(r, m, false, null, preset(m));
    },
    save(g: GodState) {
      const state = disk.getItem(key);
      if (!parseSave(state)) throw new Error("No game to save");
      return create(region, mode, true, state, g);
    },
    load(slot: Slot) {
      const state = disk.getItem(slot.key);
      if (!parseSave(state)) throw new Error("Unreadable save");
      const g = parseGod(disk.getItem(slot.key + ".god") ?? (slot.created ? null : disk.getItem(GOD_KEY)));
      if (!slot.manual && slot.created) {
        const j = read();
        j.active = slot.key;
        write(INDEX, JSON.stringify(j));
        write(REGION_KEY, slot.region);
        return slot;
      }
      return create(slot.region, slot.mode, false, state, g);
    },
  };
}

export function gameMenu(model: MenuModel, games: ReturnType<typeof saveGames>, save: () => boolean,
  rules: () => GodState, restart: (region: string) => void, available: (region: string) => boolean) {
  const page = model.makePage("games", "Save Game");
  const ui = model.uiFor(page);
  let status = "";
  const attempt = (fn: () => void) => {
    try { fn(); } catch { status = "Could not save or load. Check storage and the save file."; }
  };
  const change = (r: string, select: () => void) => attempt(() => {
    if (!available(r)) { status = label(r) + " world is unavailable."; return; }
    if (!save()) throw new Error("Autosave failed");
    select();
    restart(r);
  });
  ui.action("New Game…", () => model.show("new"));
  ui.action("Load Game…", () => attempt(() => {
    if (!save()) throw new Error("Autosave failed");
    const slots = games.list();
    const load = model.makePage("load", "Load Game", { grid: true });
    const choices = model.uiFor(load);
    for (const s of slots) {
      const stamp = s.created ? new Date(s.created).toISOString().slice(0, 16).replace("T", " ") : "Original";
      choices.action((s.manual ? "Save" : "Auto") + " · " + label(s.region) + " · " + s.mode + " · " + stamp,
        () => { model.back(); change(s.region, () => games.load(s)); });
    }
    for (const item of load.items) if (!item.done) item.wide = true;
    if (!slots.length) choices.note("No saved games yet.");
    model.show("load");
  }));
  ui.action("Save Game", () => attempt(() => {
    if (!save()) throw new Error("Autosave failed");
    games.save(rules());
    status = "Game saved. Find it under Load Game.";
  }));
  ui.note(() => status || "Autosave is on. Manual saves are kept separately.");
  const start = model.uiFor(model.makePage("new", "New Game"));
  start.action("Creative…", () => model.show("creative"));
  start.action("Survival · Leicestershire", () => change(LE, () => games.start(LE, "Survival")));
  start.note(() => status);
  const pick = model.uiFor(model.makePage("creative", "Creative · Starting region"));
  for (const r of [CY, LE]) pick.action(label(r), () => change(r, () => games.start(r, "Creative")));
  pick.note(() => status);
  model.link("Save Game…", "games");
}
