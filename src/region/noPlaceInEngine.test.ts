import { expect, test } from "vitest";

/** Every non-test source file of the engine (src/), with its comments taken out. */
const SOURCES = import.meta.glob(["../**/*.ts", "!../**/*.test.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
function engineCode(): { file: string; code: string }[] {
  return Object.entries(SOURCES).map(([file, text]) => ({
    file: file.replace(/^\.\.\//, "src/"),
    code: text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1"),
  }));
}

// the places and the one character the engine used to hold: a region's own now (regions/<id>/)
const PLACES = /\b(Harlech|Llanbedr|Porthmadog|Barmouth|Bermo|Abermaw|Penrhyn\w*|Maentwrog|Dyffryn|Talsarnau|Llandanwg|Ynys|Rhinog\w*|Castell)\b/i;
// and the OpenStreetMap ids it named: the reservoir's water and gate wall, the beach car park, the pubs, the barbed wire
const IDS = /\b(331141224|969279611|71230319|967247967|1530802130|967401077|967351694|969279641|360086821)\b/;

// (Dewi, a whole character, becomes the region's through a hook in the toolkit's Task 6: until then, his file)
const NOT_YET = new Set(["src/npc/dewi.ts"]);

test("the engine names no place: places, and the map's ids, are the region's", () => {
  const named = engineCode().flatMap(({ file, code }) => {
    if (NOT_YET.has(file)) return [];
    const m = code.match(PLACES) ?? code.match(IDS);
    return m ? [`${file}: ${m[0]}`] : [];
  });
  expect(named).toEqual([]);
});
