import { afterEach, expect, test } from "vitest";
import { BUTTONS } from "../input/gamepad";
import { CY, t, useLang } from "./lang";
import MAIN from "../main.ts?raw";
import MENU from "./menu.ts?raw";
import MENU_MODEL from "./menuModel.ts?raw";
import GOD_MENU from "../game/godMenu.ts?raw";

afterEach(() => useLang("en"));

test("in English, text is shown as written", () => {
  useLang("en");
  expect(t("Back to Game")).toBe("Back to Game");
  expect(t("Near Llanbedr")).toBe("Near Llanbedr");
});

test("in Welsh, exact text and text with names or numbers in it are translated", () => {
  useLang("cy");
  expect(t("Back to Game")).toBe("Yn ôl i'r Gêm");
  expect(t("Health")).toBe("Iechyd");
  expect(t("Near Llanbedr")).toBe("Ger Llanbedr");
  expect(t("Harlech · Upper Town")).toBe("Harlech · Y Dref Uchaf");
  expect(t("Sun 13 Dec 2026")).toBe("Sul 13 Rhag 2026");
  expect(t("You come round at Ysbyty Alltwen.")).toBe("Rydych chi'n dod atoch eich hun yn Ysbyty Alltwen.");
  expect(t("2009 SUV · damage 12%")).toBe("SUV 2009 · difrod 12%");
  expect(t("Your twin-jet airliner · 220 kn · 898 ft · throttle 100%")).toBe("Eich awyren jet ddwy injan · 220 not · 898 tr · sbardun 100%");
});

test("text with no Welsh yet is shown in English rather than lost", () => {
  useLang("cy");
  expect(t("Something nobody has translated")).toBe("Something nobody has translated");
});

// every label the menu shows, written as a literal in the code, has its Welsh
const SOURCES: Record<string, string> = { "src/main.ts": MAIN, "src/ui/menu.ts": MENU, "src/ui/menuModel.ts": MENU_MODEL, "src/game/godMenu.ts": GOD_MENU };
const literals = (file: string, re: RegExp) => [...SOURCES[file].matchAll(re)].map((m) => m[1]);
const LABEL = /\bui\.(?:toggle|slider|cycle|action|note)(?:<[^>]*>)?\("([^"]+)"/g;

test("every menu label, page title, map key entry and controller button has Welsh", () => {
  const wanted = [
    ...literals("src/main.ts", LABEL),
    ...literals("src/ui/menu.ts", LABEL),
    ...literals("src/ui/menuModel.ts", LABEL),
    ...literals("src/game/godMenu.ts", LABEL),
    ...literals("src/ui/menuModel.ts", /makePage\("\w+", "([^"]+)"/g),
    ...literals("src/ui/menuModel.ts", /addButton\(main, \(\) => "([^"]+)"/g),
    ...literals("src/ui/menuModel.ts", /\["([^"]+)", "(?:options|controls|about)"\]/g),
    ...literals("src/main.ts", /addSection\("([^"]+)"/g),
    ...literals("src/main.ts", /label: "([^"]+)" \}\)/g),
    ...literals("src/ui/menu.ts", /makePage\("\w+", "([^"]+)"/g),
    ...literals("src/ui/menu.ts", /mainButton\("([^"]+)"/g),
    ...literals("src/ui/menu.ts", /\["([^"]+)", "(?:options|controls|about)"\]/g),
    ...literals("src/ui/menu.ts", /\["[^"]+", "([^"]+)"\],/g), // the controls' descriptions
    ...literals("src/main.ts", /shape: "\w+" as const, text: "([^"]+)"/g),
    ...literals("src/main.ts", /\{ line: "#\w+", width: \d, text: "([^"]+)"/g),
    ...literals("src/main.ts", /\{ area: "#\w+", text: "([^"]+)"/g),
    ...Object.values(BUTTONS).map((b) => b.does),
  ].filter((s) => !["Language · Iaith", "£1,000", "options", "controls", "about"].includes(s));
  expect(wanted.length).toBeGreaterThan(80);
  const missing = wanted.filter((s) => CY[s] === undefined);
  expect(missing).toEqual([]);
});

test("the motorbike's line under the place name, in Welsh", () => {
  useLang("cy");
  expect(t("2019 motorbike · damage 4%")).toBe("beic modur 2019 · difrod 4%");
  useLang("en");
});
