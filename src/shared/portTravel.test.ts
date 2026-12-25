import { afterEach, expect, test, vi } from "vitest";
import { type SaveState, parseSave } from "../save";

const CY = "gogledd-cymru", LE = "leicestershire";
const places = { places: [], areas: [] };
const still = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, run: false, jump: false };

/** The host: its storage, and the game started in a region, as the native ports do. */
function host() {
  const files = new Map<string, string>();
  const disk = { full: false };
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => files.get(k) ?? null,
    setItem: (k: string, v: string) => void (disk.full || files.set(k, v)),
    removeItem: (k: string) => void files.delete(k),
  });
  const start = async (region: string, handoff = "", worlds = `${CY} ${LE}`) => {
    vi.resetModules();
    vi.stubGlobal("location", { search: `?region=${region}&alone` });
    const game = await import("./port");
    game.loadSettings();
    const player = game.createPlayer(0, 0, () => 10, places);
    game.createSky();
    game.createMenu("", worlds);
    game.createTown([], () => 10);
    const at = game.loadGame();
    return { game, player, at, arrived: handoff ? game.arrive(handoff) : false };
  };
  const saved = () => parseSave(files.get("ardudwy.save") ?? null)!;
  return { files, disk, start, saved };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

const pos = { x: 40, y: 12, z: 60 };
const everything: SaveState = {
  version: 1, region: CY, mode: "walk", camera: pos, yaw: 0.5, pitch: 0, walker: pos, car: { x: 45, z: 66, heading: 1, speed: 0, damage: 30 },
  health: 63, wanted: 2, weapon: 1, cash: 123.45, sanity: 71, minutes: 1200, day: 20900, weather: "snow",
  stash: { cannabis: 3 },
};
/** What's you, not where you are. */
const mine = ({ health, wanted, weapon, cash, sanity, day, weather, stash, garage, appearance, owned, ammo }: SaveState) => ({ health, wanted, weapon, cash, sanity, day, weather, stash, garage, appearance, owned, ammo });

test.each(["Survival", "Creative"])("a %s game goes to Leicestershire and back with everything", async (mode) => {
  const { files, start, saved } = host();
  files.set("ardudwy.save", JSON.stringify(everything));
  const { preset } = await import("../game/saveGames");
  const rules = JSON.stringify(preset(mode as "Survival" | "Creative"));
  files.set("ardudwy.save.god", rules);
  const home = await start(CY);
  expect(home.at).toEqual([40, 60]);
  expect(home.game.command("tp leics")).toContain("Travelling");
  const out = home.game.travelPending();
  expect(JSON.parse(out)).toMatchObject({ to: LE, kind: "walk" });
  expect(home.game.travelPending()).toBe("");
  const before = mine(saved());
  expect(before).toMatchObject({ health: 63, wanted: 2, cash: 123.45, day: 20900, weather: "snow" });
  home.game.saveGame(); // (as it closes: the save it left with stands)

  const there = await start(LE, out);
  expect(there.at).toBeNull(); // (the save's place is in the other region)
  expect(there.arrived).toBe(true);
  const clockTower = (await import("../region/active")).walkingStart();
  expect(there.player.step(still, 1 / 60)).toMatchObject({ x: clockTower.x, z: clockTower.z });
  expect(there.game.saveGame(true)).toBe(true);
  expect(saved().region).toBe(LE);
  expect(mine(saved())).toEqual(before);
  expect(files.get("ardudwy.save.god")).toBe(rules);
  expect(files.has("ardudwy.save.leicestershire")).toBe(false);

  expect(there.game.command("tp harlech")).toContain("Travelling");
  const back = await start(CY, there.game.travelPending());
  expect(back.arrived).toBe(true);
  expect(back.game.saveGame(true)).toBe(true);
  expect(saved().region).toBe(CY);
  expect(mine(saved())).toEqual(before);
});

test("a car left in one region isn't in the other, and is where you left it on return", async () => {
  const { files, start, saved } = host();
  files.set("ardudwy.save", JSON.stringify(everything));
  // (opened there with no arrival by /tp, which brings your car: as flying, it stays)
  const there = await start(LE);
  expect(there.at).toBeNull();
  there.game.saveGame(true);
  expect(saved().car).not.toMatchObject({ x: 45, z: 66 });
  expect(saved().elsewhere).toMatchObject({ [CY]: { x: 45, z: 66, damage: 30 } });
  const back = await start(CY);
  back.game.saveGame(true);
  expect(saved().car).toMatchObject({ x: 45, z: 66, damage: 30 });
});

test("you stay put when the save fails, or the other world isn't there", async () => {
  const { files, disk, start } = host();
  files.set("ardudwy.save", JSON.stringify(everything));
  const here = await start(CY, "", CY);
  expect(here.game.command("tp leics")).toContain("unavailable");
  const both = await start(CY);
  disk.full = true;
  both.game.command("money 5");
  expect(both.game.command("tp leics")).toContain("unavailable");
  expect(both.game.travelPending()).toBe("");
});
