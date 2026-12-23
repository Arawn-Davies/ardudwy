import { expect, test } from "vitest";
import { gameMenu, gameWallet, preset, saveGames } from "./saveGames";
import { createMenuModel } from "../ui/menuModel";
import { saveKey } from "../save";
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
