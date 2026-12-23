/**
 * The ERYRI renderer's switch (docs/eryri.md). Chosen in Video Settings (graphics.ts `engine`), read once at
 * start: nothing of ERYRI's (its scans, ground cover, sky) is loaded or built on Classic.
 */
import { fallBackToClassic, graphicsWanted } from "../ui/graphics";

const wanted = typeof document !== "undefined" && graphicsWanted().engine === "eryri";
let failed = false;

/** Whether this start is drawn by ERYRI. */
export function eryri(): boolean {
  return wanted && !failed;
}

/**
 * ERYRI couldn't start (a scan that won't load, a shader this device can't compile, a part that threw): back on
 * Classic, saved, and the page reloaded, once; the player's told why on the next start (takeFallbackNote).
 */
export function eryriFailed(reason: string): void {
  if (!wanted || failed) return;
  failed = true;
  console.error("ERYRI couldn't start:", reason);
  fallBackToClassic(localStorage, sessionStorage, reason);
  location.reload();
}
