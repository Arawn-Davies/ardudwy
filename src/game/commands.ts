/** The command console's commands (cheats included): what they're called, how to use them, what they do. */

import { destinations } from "../region/active";

export type Command = { name: string; usage: string; help: string };

export const COMMANDS: Command[] = [
  { name: "help", usage: "help", help: "this list" },
  { name: "tp", usage: "tp <place> | tp <x> <z>", help: `go to a place or coordinates. Region shortcuts: ${destinations.map(p=>"/tp "+p.shortcut).join(", ")}` },
  { name: "spawn", usage: "spawn car|plane|jet|widebody|fighter|vtol|jumpjet|bike|motorbike|jetpack", help: "a vehicle beside you (plane: light aircraft; jet: twin-jet airliner; widebody: tri-jet; fighter: fighter jet; vtol or jumpjet: a jump jet that hovers)" },
  { name: "give", usage: "give <weapon>|all|ammo|<drug> [n]|drugs", help: "a weapon (all: every one; ammo: full ammunition), or a substance (n of it, default 5; drugs: five of each)" },
  { name: "money", usage: "money <pounds>", help: "set the cash in your pocket" },
  { name: "health", usage: "health <0-100>", help: "set your health" },
  { name: "refuel", usage: "refuel", help: "buy fuel while stopped" },
  { name: "heal", usage: "heal", help: "full health and sanity, nothing in your system" },
  { name: "sanity", usage: "sanity <0-100>", help: "set your sanity" },
  { name: "wanted", usage: "wanted <0-5>", help: "set the wanted level" },
  { name: "time", usage: "time <hh:mm|dawn|morning|noon|afternoon|evening|dusk|night|midnight>", help: "set the time of day" },
  { name: "weather", usage: "weather clear|cloudy|rain|fog|snow|thunderstorm", help: "change the weather" },
  { name: "disaster", usage: "disaster surge|earthquake [1-10]|gale", help: "start a natural disaster" },
  { name: "debug", usage: "debug [setting] [value]", help: "list, inspect or change debug settings" },
  { name: "superjump", usage: "superjump on|off", help: "triple jump speed" },
  { name: "moongravity", usage: "moongravity on|off", help: "one-sixth gravity on foot" },
  { name: "repair", usage: "repair", help: "repair your car" },
  { name: "drink", usage: "drink <0-30>", help: "set alcohol units" },
  { name: "sober", usage: "sober", help: "clear alcohol and substance effects" },
  { name: "bonus", usage: "bonus", help: "add £1,000" },
  { name: "earthquake", usage: "earthquake [1-10]", help: "start a quake of the given magnitude" },
  { name: "god", usage: "god on|off", help: "enable invincibility or disable debug effects" },
  { name: "fly", usage: "fly", help: "the free camera (F to walk again)" },
  { name: "clear", usage: "clear", help: "clear the console" },
];

/** A line split into a command and its arguments (quotes keep spaces together), or why it can't be. */
export function parseCommand(line: string): { name: string; args: string[] } | { error: string } | undefined {
  const parts = line.trim().match(/"[^"]*"|\S+/g);
  if (!parts) return undefined;
  const name = parts[0].replace(/^\//, "").toLowerCase();
  if (!COMMANDS.some((c) => c.name === name)) return { error: `No such command "${parts[0]}". Type /help for the list.` };
  return { name, args: parts.slice(1).map((a) => a.replace(/^"|"$/g, "")) };
}

/** Tab: finish the command name when what's typed picks out just one. */
export function complete(typed: string): string {
  const prefix = typed.startsWith("/") ? "/" : "";
  if (typed.includes(" ")) return typed;
  const hits = COMMANDS.filter((c) => c.name.startsWith(typed.slice(prefix.length).toLowerCase()));
  return hits.length === 1 ? `${prefix}${hits[0].name} ` : typed;
}
