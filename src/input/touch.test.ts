import { afterEach, describe, expect, it, vi } from "vitest";
import { wantsTouch } from "./touch";

/** A browser with these media answers, touch points and user agent. */
function browser(media: Record<string, boolean>, maxTouchPoints: number, userAgent: string, search = "") {
  vi.stubGlobal("window", { location: { search }, matchMedia: (q: string) => ({ matches: media[q] ?? false }) });
  vi.stubGlobal("navigator", { maxTouchPoints, userAgent });
}

const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

describe("wantsTouch", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("a phone whose Chrome also reports a fine pointer (many Android phones do) gets the controls", () => {
    browser({ "(pointer: coarse)": true, "(any-pointer: fine)": true }, 5, ANDROID);
    expect(wantsTouch()).toBe(true);
  });

  it("an Android phone in Chrome's desktop-site mode (no coarse pointer reported) gets them by its touch points", () => {
    browser({ "(any-pointer: fine)": true }, 5, "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Android");
    expect(wantsTouch()).toBe(true);
  });

  it("an iPhone gets them", () => {
    browser({ "(pointer: coarse)": true }, 5, IPHONE);
    expect(wantsTouch()).toBe(true);
  });

  it("an iPad asking for the desktop site (a Mac's user agent, but touch points) gets them", () => {
    browser({ "(pointer: coarse)": true }, 5, MAC);
    expect(wantsTouch()).toBe(true);
  });

  it("a desktop with a mouse doesn't", () => {
    browser({ "(pointer: fine)": true, "(any-pointer: fine)": true }, 0, MAC);
    expect(wantsTouch()).toBe(false);
  });

  it("a touchscreen laptop driven by its trackpad (primary pointer fine) doesn't", () => {
    browser({ "(pointer: fine)": true, "(any-pointer: fine)": true, "(any-pointer: coarse)": true }, 10, WINDOWS);
    expect(wantsTouch()).toBe(false);
  });

  it("?touch=1 always does", () => {
    browser({ "(pointer: fine)": true }, 0, MAC, "?touch=1");
    expect(wantsTouch()).toBe(true);
  });
});
