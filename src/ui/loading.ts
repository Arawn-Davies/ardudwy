import { region } from "../region/active";
import type { Lang } from "./lang";

/**
 * What the splash says while the world loads, a line at a time (as The Sims' loading screens do): the
 * business of a day round here. Shared by the web game's splash and the native ports'.
 */
/** Lines for a region that has none of its own. */
const PLAIN: Record<Lang, string[]> = { en: ["Loading the map…"], cy: ["Llwytho'r map…"] };

/** The region's loading lines in `lang` (its English where it has none in that language), else plain ones. */
export function loadingLines(lang: Lang): string[] {
  const own = region().text?.loading;
  return own?.[lang] ?? own?.en ?? PLAIN[lang];
}

/** Seconds each line stays up. */
export const LOADING_LINE_SECONDS = 1.8;

/** The line to show `seconds` into the load, in `lang`: in turn, from a starting point that changes each time. */
export function loadingLine(seconds: number, start: number, lang: Lang = "en"): string {
  const lines = loadingLines(lang);
  return lines[(start + Math.floor(seconds / LOADING_LINE_SECONDS)) % lines.length];
}
