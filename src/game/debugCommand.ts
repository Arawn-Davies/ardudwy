import { GOD_DEFAULTS, LIMITS, WEATHERS, type GodState, type GodWeather } from "./god";
import type { GodDeps } from "./godMenu";

export type DebugControls = Pick<GodDeps, "god" | "set">;
const keys = Object.keys(GOD_DEFAULTS) as (keyof GodState)[];
const name = (key: keyof GodState) => key === "on" ? "enabled" : key.toLowerCase();

export function debugCommand(args: string[], controls: DebugControls): string[] {
  const { god, set } = controls;
  const [option, value] = args.map(s => s.toLowerCase());
  const status = (k: keyof GodState) => {
    const v = god()[k];
    return name(k) + " " + (typeof v === "boolean" ? v ? "on" : "off" : v);
  };
  if (!option) return keys.map(k => "/debug " + status(k));
  const key = keys.find(k => name(k) === option);
  if (!key || args.length > 2) return ["! Use /debug to list settings."];
  if (value !== undefined) {
    if (key === "weather") {
      if (!WEATHERS.includes(value as GodWeather)) return ["! /debug weather " + WEATHERS.join("|")];
      set(key)(value as GodWeather);
    } else if (Object.hasOwn(LIMITS, key)) {
      const k = key as keyof typeof LIMITS;
      const [lo, hi] = LIMITS[k];
      const n = Number(value);
      if (!value.trim() || !Number.isFinite(n) || n < lo || n > hi || (k === "wantedLock" && !Number.isInteger(n)))
        return ["! /debug " + option + " " + lo + " to " + hi];
      set(k)(n);
    } else {
      if (value !== "on" && value !== "off") return ["! /debug " + option + " on|off"];
      set(key)(value === "on");
    }
  }
  return [status(key) + (!god().on && key !== "on" ? " (inactive until /debug enabled on)" : "")];
}
