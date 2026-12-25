import { destinations } from "../region/active";
import { WEAPONS } from "../combat/weapons";
import { SUBSTANCES, type SubstanceId, findSubstance, substance } from "../items/substances";
import { clockText } from "../world/sky";
import { COMMANDS, parseCommand } from "./commands";

/** What `spawn` (and God Mode) puts beside you, or, the jetpack, on you. */
export type SpawnKind = "car" | "plane" | "jet" | "widebody" | "fighter" | "jumpjet" | "vtol" | "bike" | "motorbike" | "jetpack";
export type DisasterKind = "surge" | "earthquake" | "gale";
type Spot = { name: string; x: number; z: number };

/**
 * What the console's commands work on. The web game passes everything; a port passes what it has (a
 * command whose system isn't given says so).
 */
export type CommandDeps = {
  /** Put you at (x, z), out of whatever you were in. */
  travelTo?: (to: string, label: string) => boolean;
  teleport: (x: number, z: number) => void;
  /** The places you can go by name (towns, villages, stations, the airfield). */
  spots: () => Spot[];
  spawn?: (kind: SpawnKind) => string;
  combat: {
    give(id: string): boolean;
    equip(id: string): unknown;
    current(): { id: string; name: string };
    setHealth(h: number): void;
    setWanted(level: number): void;
    view(): { health: number; wanted: number };
  };
  habit: { sanity: number; stash: Record<SubstanceId, number>; active: unknown[] };
  wallet: { cash: number };
  clock: { minutes: number };
  weather?: { kind: string; next: string; blend: number };
  /** Start one: false if refused (one's already on, and it said so). */
  disaster?: (kind: DisasterKind) => boolean | void;
  god: { on: () => boolean; set: (on: boolean) => void };
  /** Into the free camera. */
  fly?: () => void;
  /** Empty the console's lines. */
  clear?: () => void;
  /** The keys named in what's said back (the web game's; a port names its buttons). */
  keys?: { take: string; walk: string };
};

/** Run a console line: what it says back, a line each ("!" first: it went wrong). Shared by the web game and the ports. */
export function runCommand(line: string, d: CommandDeps): string[] {
  const c = parseCommand(line);
  if (!c) return [];
  if ("error" in c) return [`! ${c.error}`];
  const [a0, a1] = c.args;
  const n = (v: string | undefined) => (v === undefined ? NaN : Number(v));
  const keys = d.keys ?? { take: "T to choose it, G to take it", walk: "F to walk again" };
  switch (c.name) {
    case "help":
      return COMMANDS.map((x) => `${x.usage.padEnd(34)} ${x.help}`);
    case "clear":
      d.clear?.();
      return [];
    case "tp": {
      const want = c.args.join(" ").toLowerCase();
      const destination = destinations.find(p => p.names.some(name => name.toLowerCase() === want));
      if (destination) {
        const { label } = destination;
        return [d.travelTo?.(destination.id,label) ? `Travelling to ${label}.` : `! ${label} is unavailable.`];
      }
      if (Number.isFinite(n(a0)) && Number.isFinite(n(a1))) {
        d.teleport(n(a0), n(a1));
        return [`At ${a0}, ${a1}.`];
      }
      if (!want) return ["! tp <place> | tp <x> <z>"];
      const spots = d.spots();
      const hit =
        spots.find((p) => p.name.toLowerCase() === want) ??
        spots.find((p) => p.name.toLowerCase().startsWith(want)) ??
        spots.find((p) => p.name.toLowerCase().includes(want));
      if (!hit) return [`! Nowhere called "${c.args.join(" ")}".`];
      d.teleport(hit.x, hit.z);
      return [`Arrived at ${hit.name}`];
    }
    case "spawn":
      if (!d.spawn) return ["! Nothing to spawn here."];
      return a0 === "car" || a0 === "plane" || a0 === "jet" || a0 === "widebody" || a0 === "fighter" || a0 === "jumpjet" || a0 === "vtol" || a0 === "bike" || a0 === "motorbike" || a0 === "jetpack" ? [d.spawn(a0)] : ["! spawn car|plane|jet|widebody|fighter|vtol|jumpjet|bike|motorbike|jetpack"];
    case "give": {
      if (!a0) return ["! give <weapon>|all|ammo|<drug> [n]|drugs"]; // (an empty name matches every weapon)
      // substances: give drugs (five of each), or give <substance> [how many]
      if (a0 === "drugs") {
        for (const sub of SUBSTANCES) d.habit.stash[sub.id] += 5;
        return ["Five of everything"];
      }
      const sub = a0 ? findSubstance(a0) : undefined;
      if (sub) {
        const count = Number.isFinite(n(a1)) ? Math.max(1, Math.min(99, Math.round(n(a1)))) : 5;
        d.habit.stash[sub] += count;
        return [`${count} × ${substance(sub).name}. ${keys.take}.`];
      }
      if (a0 === "all") {
        for (const w of WEAPONS) d.combat.give(w.id);
        return ["All weapons"];
      }
      if (a0 === "ammo") {
        d.combat.give(d.combat.current().id);
        return [`More ammunition for the ${d.combat.current().name.toLowerCase()}.`];
      }
      const w = WEAPONS.find((x) => x.id === a0 || x.name.toLowerCase().includes(c.args.join(" ").toLowerCase()));
      if (!w) return [`! No weapon "${c.args.join(" ")}". Try: ${WEAPONS.map((x) => x.id).join(", ")}`];
      d.combat.give(w.id);
      d.combat.equip(w.id);
      return [`${w.name}, in your hand.`];
    }
    case "money":
      if (!Number.isFinite(n(a0))) return ["! money <pounds>"];
      d.wallet.cash = Math.max(0, Math.round(n(a0) * 100) / 100);
      return [`£${d.wallet.cash.toFixed(2)} in your pocket.`];
    case "health":
      if (!Number.isFinite(n(a0))) return ["! health <0-100>"];
      d.combat.setHealth(n(a0));
      return [`Health ${Math.round(d.combat.view().health)}.`];
    case "heal":
      d.combat.setHealth(100);
      d.habit.sanity = 100;
      d.habit.active = [];
      return ["Right as rain."];
    case "sanity":
      if (!Number.isFinite(n(a0))) return ["! sanity <0-100>"];
      d.habit.sanity = Math.max(0, Math.min(100, n(a0)));
      return [`Sanity ${d.habit.sanity}.`];
    case "wanted":
      if (!Number.isFinite(n(a0))) return ["! wanted <0-5>"];
      d.combat.setWanted(n(a0));
      return [`Wanted level ${d.combat.view().wanted}.`];
    case "time": {
      const m = /^(\d{1,2}):?(\d{2})?$/.exec(a0 ?? "");
      if (!m || Number(m[1]) > 23 || Number(m[2] ?? 0) > 59) return ["! time <hh:mm>"];
      d.clock.minutes = Number(m[1]) * 60 + Number(m[2] ?? 0);
      return [`It's ${clockText(d.clock.minutes)}.`];
    }
    case "weather": {
      if (a0 !== "clear" && a0 !== "cloudy" && a0 !== "rain" && a0 !== "fog" && a0 !== "snow" && a0 !== "thunderstorm") return ["! weather clear|cloudy|rain|fog|snow|thunderstorm"];
      if (!d.weather) return ["! No weather here."];
      d.weather.kind = d.weather.next = a0;
      d.weather.blend = 1;
      return [`The weather: ${a0}.`];
    }
    case "disaster":
      if (a0 !== "surge" && a0 !== "earthquake" && a0 !== "gale") return ["! disaster surge|earthquake|gale"];
      if (!d.disaster) return ["! No disasters here yet."];
      if (d.disaster(a0) === false) return []; // (refused: it's said why)
      return [`A ${a0 === "surge" ? "storm surge" : a0}.`];
    case "god":
      if (a0 !== "on" && a0 !== "off") return [`! god on|off (it's ${d.god.on() ? "on" : "off"})`];
      d.god.set(a0 === "on");
      return [`God Mode ${a0}.`];
    case "fly":
      d.fly?.();
      return [`The free camera. ${keys.walk}.`];
  }
  return [];
}
