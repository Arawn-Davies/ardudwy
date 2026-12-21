import { expect, test } from "vitest";
import { coverColourer, decodeCover } from "./landcover";

const CLASSES = ["grass", "field", "gardens", "fairway", "heath", "woodland", "marsh", "sand", "rock", "shore"];

test("decodeCover checks the size", () => {
  expect(decodeCover(new Uint8Array(9).buffer, 3)).toHaveLength(9);
  expect(() => decodeCover(new Uint8Array(8).buffer, 3)).toThrow(/expected 9 bytes, got 8/);
});

test("each class has its own colour, and sand is lighter than woodland", () => {
  const cover = new Uint8Array([CLASSES.indexOf("sand"), CLASSES.indexOf("woodland")]);
  const colour = coverColourer(cover, 2, 1, CLASSES, 0);
  const sand = [0, 0, 0];
  const wood = [0, 0, 0];
  colour(0, 0, sand);
  colour(1, 0, wood);
  const light = (c: number[]) => c[0] + c[1] + c[2];
  expect(light(sand)).toBeGreaterThan(light(wood) * 2);
});

test("cover samples are spaced `step` height samples apart", () => {
  // 2x2 cover at step 2 serves a 3x3 height grid's even samples
  const cover = new Uint8Array([0, CLASSES.indexOf("sand"), 0, 0]);
  const colour = coverColourer(cover, 2, 2, CLASSES, 0);
  const a = [0, 0, 0];
  const b = [0, 0, 0];
  colour(2, 0, a); // height sample (2, 0) is cover sample (1, 0): sand
  colour(0, 0, b);
  expect(a).not.toEqual(b);
});

test("colours vary a little from place to place but not between calls", () => {
  const cover = new Uint8Array(100).fill(0);
  const colour = coverColourer(cover, 10, 1, CLASSES, 0.06);
  const seen = new Set<string>();
  for (let i = 0; i < 10; i++) {
    const c = [0, 0, 0];
    colour(i, 3, c);
    seen.add(c.map((v) => v.toFixed(4)).join());
    const again = [0, 0, 0];
    colour(i, 3, again);
    expect(again).toEqual(c);
  }
  expect(seen.size).toBeGreaterThan(5);
});

test("an unknown class falls back to grass", () => {
  const colour = coverColourer(new Uint8Array([200]), 1, 1, CLASSES, 0);
  const grass = coverColourer(new Uint8Array([0]), 1, 1, CLASSES, 0);
  const a = [0, 0, 0];
  const b = [0, 0, 0];
  colour(0, 0, a);
  grass(0, 0, b);
  expect(a).toEqual(b);
});

test("a town's paved ground has its own colour (stone grey), not grass", async () => {
  const { COVER_COLOURS } = await import("../shared/look");
  expect(COVER_COLOURS.paved).toBeDefined();
  expect(COVER_COLOURS.paved).not.toBe(COVER_COLOURS.grass);
});
