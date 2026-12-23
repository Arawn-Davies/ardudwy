import { expect, test } from "vitest";
import { COAST, LAND, SEA, seaCells } from "./seaMap";

/** A map from rows of characters: "~" ground below the sea, "#" land, "." no ground known. */
const grid = (rows: string[]) => ({
  cols: rows[0].length,
  rows: rows.length,
  at: (c: number, r: number) => ({ "~": -2, "#": 30, ".": undefined })[rows[r][c] as "~" | "#" | "."],
  seaLevel: 0.4,
});
const show = (g: ReturnType<typeof grid>, cells: Uint8Array) =>
  Array.from({ length: g.rows }, (_, r) => Array.from({ length: g.cols }, (_, c) => ({ [SEA]: "~", [COAST]: "|", [LAND]: "#" })[cells[r * g.cols + c]]).join(""));

test("ground below the sea's level is sea, and the land along it is the coast", () => {
  const g = grid(["~~##", "~~##", "~~##"]);
  expect(show(g, seaCells(g))).toEqual(["~~|#", "~~|#", "~~|#"]);
});

test("no ground known: sea where it joins the sea (open water past the coast), land where it doesn't", () => {
  const g = grid(["..~~#.", "..~~#.", "..~~#."]);
  expect(show(g, seaCells(g))).toEqual(["~~~~|#", "~~~~|#", "~~~~|#"]);
});

test("a county with no sea (Leicestershire) has none, however much of its square isn't known", () => {
  const g = grid(["....", ".##.", ".##.", "...."]);
  expect(show(g, seaCells(g))).toEqual(["####", "####", "####", "####"]);
});

test("the sea's level itself is sea, as the game draws it", () => {
  const g = { cols: 2, rows: 1, at: (c: number) => (c === 0 ? 0.4 : 0.41), seaLevel: 0.4 };
  expect(Array.from(seaCells(g))).toEqual([SEA, COAST]);
});
