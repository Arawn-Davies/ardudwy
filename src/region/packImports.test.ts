import { expect, test } from "vitest";

// Every region pack's source (regions/<id>/**), as text
const PACK_FILES = import.meta.glob(["../../regions/**/*.ts", "!../../regions/**/*.test.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
// The engine modules a pack may take values from: ones that read no region as they load (the engine reads the
// region as its modules load, so a pack taking a value from one of those would be read before it was made)
const VALUES_FROM = new Set(["src/region/api", "src/items/substances"]);

test("a region pack takes values only from engine modules that don't read the region as they load", () => {
  const bad: string[] = [];
  for (const [file, text] of Object.entries(PACK_FILES))
    for (const m of text.matchAll(/^import (?!type )[^;]*from "((?:\.\.\/)+src\/[^"]+)";/gm)) {
      const from = m[1].replace(/^(\.\.\/)+/, "");
      if (!VALUES_FROM.has(from)) bad.push(`${file}: ${from}`);
    }
  expect(Object.keys(PACK_FILES).length).toBeGreaterThan(3);
  expect(bad).toEqual([]);
});
