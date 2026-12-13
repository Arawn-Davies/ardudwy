import { describe, expect, it } from "vitest";
import { cssFilter } from "./cssFilter";

const apply = (f: ReturnType<typeof cssFilter>, rgb: number[]) =>
  [0, 1, 2].map((i) => f.matrix[i * 3] * rgb[0] + f.matrix[i * 3 + 1] * rgb[1] + f.matrix[i * 3 + 2] * rgb[2] + f.offset[i]);

describe("a CSS filter as a colour matrix", () => {
  it("none is the identity", () => {
    expect(apply(cssFilter("none"), [0.2, 0.4, 0.6])).toEqual([0.2, 0.4, 0.6]);
  });
  it("grayscale(1) makes grey of the luminance", () => {
    const [r, g, b] = apply(cssFilter("grayscale(1)"), [1, 0, 0]);
    expect(r).toBeCloseTo(0.2126);
    expect(g).toBeCloseTo(0.2126);
    expect(b).toBeCloseTo(0.2126);
  });
  it("contrast pivots on mid-grey, then brightness scales", () => {
    const f = cssFilter("contrast(2) brightness(0.5)");
    expect(apply(f, [0.5, 0.5, 0.5])[0]).toBeCloseTo(0.25);
    expect(apply(f, [0.75, 0.75, 0.75])[0]).toBeCloseTo(0.5);
  });
  it("saturate(0) is greyscale; blur is kept apart", () => {
    const f = cssFilter("saturate(0) blur(2px)");
    expect(apply(f, [0, 1, 0])[0]).toBeCloseTo(0.715);
    expect(f.blur).toBe(2);
  });
});
