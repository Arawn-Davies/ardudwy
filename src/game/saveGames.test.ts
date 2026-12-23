import { expect, test } from "vitest";
import { gameMenu, gameWallet, preset, saveGames } from "./saveGames";
import { createMenuModel } from "../ui/menuModel";
import { saveKey } from "../save";
import { REGION_KEY } from "../region/active";
const cy = "gogledd-cymru", le = "leicestershire";
function disk() {
  const files = new Map<string, string>();
  return { getItem: (k: string) => files.get(k) ?? null, setItem: (k: string, v: string) => files.set(k, v) };
}
const pos = { x: 1, y: 2, z: 3 };
const state = JSON.stringify({version:1, mode:"walk", camera:pos, walker:pos, yaw:0, pitch:0, health:90, wanted:0, weapon:1});
test("fresh games keep Creative perks across autosaves and don't spend ordinary cash", () => {
  const d = disk(), games = saveGames(cy, d);
  d.setItem(games.key, state);
  const rules = saveGames(cy, d).rules;
  expect(rules).toMatchObject({on:true, infiniteAmmo:true, infiniteHealth:true, infiniteMoney:true, rapidFire:true, noCarDamage:true, infiniteNitrous:true, carPower:6});
  const wallet = gameWallet(20, () => rules);
  wallet.cash -= 1000;
  expect(wallet.cash).toBe(999999);
  rules.on = false;
  expect(wallet.cash).toBe(20);
});
test("legacy and manual saves survive a new game and later autosaves", () => {
  const d = disk();
  d.setItem(saveKey(cy), state);
  const old = saveGames(cy, d);
  expect(old.rules.on).toBe(false);
  const slot = old.save(preset("Creative"));
  old.start(le, "Survival");
  expect(saveGames(le, d).rules.on).toBe(false);
  expect(() => old.start(cy, "Survival")).toThrow();
  old.start(cy, "Creative");
  const restored = old.load(slot);
  expect(restored.key).not.toBe(slot.key);
  expect(saveGames(cy, d).rules.carPower).toBe(6);
  d.setItem(restored.key, "new");
  expect(d.getItem(slot.key)).toBe(state);
  expect(d.getItem(old.key)).toBe(state);
});
test("menu checks installed regions and failed writes before restarting", () => {
  const d = disk(), games = saveGames(cy, d), m = createMenuModel();
  let target = "";
  gameMenu(m, games, () => true, () => games.rules, r => { target = r; }, r => r === cy);
  m.open(); m.show("new"); m.focusAt(1); m.choose();
  expect(target).toBe("");
  m.show("creative"); m.choose();
  expect(target).toBe(cy);
  d.setItem = () => new Map();
  expect(() => games.start(le, "Survival")).toThrow();
});

const at = (cash: number, region?: string) => JSON.stringify({ ...JSON.parse(state), cash, ...(region ? { region } : {}) });
test("one game follows you between the regions, with its mode and god settings", () => {
  const d = disk(), home = saveGames(cy, d);
  home.start(le, "Survival");
  const there = saveGames(le, d);
  d.setItem(there.key, at(42, le));
  const back = saveGames(cy, d);
  expect(back.key).toBe(there.key);
  expect(back.current()).toMatchObject({ cash: 42, region: le });
  expect(back.rules).toMatchObject({ on: false, infiniteMoney: false });
  expect(back.mode).toBe("Survival");
});
test("an old game in each region: the one opened first goes on, the other's kept to load", () => {
  for (const [first, cash, other] of [[cy, 1, 2], [le, 2, 1]] as const) {
    const d = disk();
    d.setItem(saveKey(cy), at(1));
    d.setItem(saveKey(le), at(2));
    const games = saveGames(first, d);
    expect(games.current()).toMatchObject({ cash, region: first });
    const elsewhere = first === cy ? le : cy;
    expect(saveGames(elsewhere, d).current()).toMatchObject({ cash, region: first }); // (not that region's own old one)
    const slot = games.list().find((s) => s.region === elsewhere)!;
    games.load(slot);
    expect(saveGames(first, d).current()).toMatchObject({ cash: other, region: elsewhere });
    expect(d.getItem(saveKey(cy))).toBe(at(1));
    expect(d.getItem(saveKey(le))).toBe(at(2));
  }
});
test("only Leicestershire has an old game: it's the one that goes on, wherever you open", () => {
  const d = disk();
  d.setItem(saveKey(le), at(7));
  expect(saveGames(cy, d).current()).toMatchObject({ cash: 7, region: le });
});
test("the games active in each region before are migrated, neither lost", () => {
  const d = disk();
  const slot = (key: string, region: string) => ({ key, region, mode: "Survival", manual: false, created: Number(key.split(".")[2]) });
  d.setItem("ardudwy-games-v1", JSON.stringify({ active: { [cy]: "ardudwy.game.1", [le]: "ardudwy.game.2" }, slots: [slot("ardudwy.game.1", cy), slot("ardudwy.game.2", le)] }));
  d.setItem("ardudwy.game.1", at(1));
  d.setItem("ardudwy.game.2", at(2));
  expect(saveGames(le, d).key).toBe("ardudwy.game.2");
  const games = saveGames(cy, d);
  expect(games.key).toBe("ardudwy.game.2");
  expect(games.list().map((s) => [s.key, s.region])).toEqual([["ardudwy.game.1", cy], ["ardudwy.game.2", le]]);
});
test("Load Game opens the region the game was in, not the one it began in", () => {
  const d = disk(), games = saveGames(cy, d);
  games.start(cy, "Creative");
  const on = saveGames(cy, d);
  d.setItem(on.key, at(5, le));
  expect(on.list()[0].region).toBe(le);
  on.load(on.list()[0]);
  expect(d.getItem(REGION_KEY)).toBe(le);
});
