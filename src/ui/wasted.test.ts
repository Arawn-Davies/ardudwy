import { expect, test } from "vitest";
import { WASTED_WORDS, wastedWord } from "./wasted";

test("going down gets a word for it, any of them, depending on the roll", () => {
  expect(wastedWord(0)).toBe(WASTED_WORDS[0]);
  expect(wastedWord(0.9999)).toBe(WASTED_WORDS[WASTED_WORDS.length - 1]);
  expect(new Set(Array.from({ length: 200 }, (_, i) => wastedWord(i / 200))).size).toBe(WASTED_WORDS.length);
});

test("the words are shouty", () => {
  for (const w of WASTED_WORDS) expect(w).toBe(w.toUpperCase());
});
