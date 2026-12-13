import { WEAPONS } from "../combat/weapons";
import { SUBSTANCES, type SubstanceId, substance } from "../items/substances";
import type { UI } from "../ui/menuModel";
import { type GodState, type GodWeather, LIMITS } from "./god";

/**
 * What God Mode works on. The web game passes everything; a port passes what it has (an action whose
 * system isn't given isn't offered).
 */
export type GodDeps = {
  god: () => GodState;
  set: <K extends keyof GodState>(k: K) => (v: GodState[K]) => void;
  clock: { minutes: number };
  combat: { view(): { health: number }; setHealth(h: number): void; give(id: string): boolean };
  habit: { sanity: number; stash: Record<SubstanceId, number>; active: unknown[] };
  wallet: { cash: number };
  say: (text: string) => void;
  close: () => void;
  drunk?: { units: number };
  spawn?: (kind: "car" | "plane" | "jet" | "widebody" | "bike") => string;
  disaster?: () => void;
  repairCar?: () => void;
  teleport?: { targets: () => { name: string; x: number; z: number }[]; go: (t: { name: string; x: number; z: number }) => void };
};

/** The God Mode page: switches, sliders and one-press gifts, as the web game's. */
export function buildGodMode(ui: UI, d: GodDeps): void {
  const god = d.god;
  let substancePick: SubstanceId = "cannabis";
  let teleportPick = 0;
  ui.toggle("God mode", () => god().on, d.set("on"));
  ui.note("Nothing below applies until God mode is on. Kept between visits.");
  ui.toggle("Infinite health", () => god().infiniteHealth, d.set("infiniteHealth"));
  ui.toggle("Infinite sanity", () => god().infiniteSanity, d.set("infiniteSanity"));
  ui.toggle("Infinite ammo", () => god().infiniteAmmo, d.set("infiniteAmmo"));
  ui.toggle("Rapid fire", () => god().rapidFire, d.set("rapidFire"));
  ui.toggle("Cars take no damage", () => god().noCarDamage, d.set("noCarDamage"));
  ui.cycle("Wanted level", [-1, 0, 1, 2, 3, 4, 5], (v) => (v < 0 ? "as the game decides" : `held at ${v} ★`), () => god().wantedLock, d.set("wantedLock"));
  ui.slider("Time speed (x)", LIMITS.timeScale[0], LIMITS.timeScale[1], 0.5, () => god().timeScale, d.set("timeScale"));
  ui.slider("Walking speed (x)", LIMITS.walkPace[0], LIMITS.walkPace[1], 0.25, () => god().walkPace, d.set("walkPace"));
  ui.slider("Car power (x)", LIMITS.carPower[0], LIMITS.carPower[1], 0.25, () => god().carPower, d.set("carPower"));
  ui.slider("Traffic (x)", LIMITS.traffic[0], LIMITS.traffic[1], 0.1, () => god().traffic, d.set("traffic"));
  ui.cycle<GodWeather>("Weather", ["any", "clear", "cloudy", "rain", "fog"], (v) => (v === "any" ? "changes as it will" : `held: ${v}`), () => god().weather, d.set("weather"));
  ui.slider("Time of day (hours)", 0, 23.99, 0.25, () => d.clock.minutes / 60, (h) => (d.clock.minutes = h * 60));
  ui.slider("Health", 1, 100, 1, () => d.combat.view().health, (h) => d.combat.setHealth(h));
  ui.slider("Sanity", 0, 100, 1, () => d.habit.sanity, (v) => (d.habit.sanity = v));
  const drunk = d.drunk;
  if (drunk) ui.slider("Drink (units)", 0, 30, 0.5, () => drunk.units, (v) => (drunk.units = v));
  ui.action("Give every weapon (and its ammo)", () => {
    for (const w of WEAPONS) d.combat.give(w.id);
    d.say("Every weapon, and ammo for the guns.");
  });
  ui.action("Five of every substance", () => {
    for (const sub of SUBSTANCES) d.habit.stash[sub.id] += 5;
    d.say("Five of everything.");
  });
  // or just the one: choose it, then give it
  ui.cycle("Substance", SUBSTANCES.map((sub) => sub.id), (id) => substance(id).name, () => substancePick, (id) => (substancePick = id));
  ui.action("Give five of it", () => {
    d.habit.stash[substancePick] += 5;
    d.say(`5 × ${substance(substancePick).name}. T to choose it, G to take it.`);
  });
  const spawn = d.spawn;
  if (spawn) {
    ui.action("Spawn a car beside you", () => (d.close(), d.say(spawn("car"))));
    ui.action("Spawn a light aircraft in front of you", () => (d.close(), d.say(spawn("plane"))));
    ui.action("Spawn a twin-jet airliner in front of you", () => (d.close(), d.say(spawn("jet"))));
    ui.action("Spawn a tri-jet wide-body in front of you", () => (d.close(), d.say(spawn("widebody"))));
    ui.action("Spawn a bicycle beside you", () => (d.close(), d.say(spawn("bike"))));
  }
  const disaster = d.disaster;
  if (disaster) ui.action("Start a natural disaster", () => (disaster(), d.close()));
  ui.action("£1,000", () => {
    d.wallet.cash += 1000;
    d.say("£1,000 richer.");
  });
  ui.action("Sober up", () => {
    d.habit.active = [];
    if (drunk) drunk.units = 0;
    d.say("Clear-headed again.");
  });
  const repair = d.repairCar;
  if (repair) ui.action("Repair the car", repair);
  const tp = d.teleport;
  if (tp) {
    ui.cycle("Teleport to", Array.from({ length: 80 }, (_, i) => i), (i) => tp.targets()[i % Math.max(1, tp.targets().length)]?.name ?? "-", () => teleportPick, (i) => (teleportPick = i));
    ui.action("Go there", () => {
      const list = tp.targets();
      const t = list[teleportPick % Math.max(1, list.length)];
      if (!t) return;
      tp.go(t);
      d.close();
    });
  }
}
