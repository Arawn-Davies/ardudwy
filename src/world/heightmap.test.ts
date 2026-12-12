import { expect, test } from "vitest";
import { decodeHeights, sampleHeight } from "./heightmap";

const ENC = { scale: 0.02, offset: -100 };

test("decodeHeights", () => {
  const buf = new Uint16Array([5000, 6000, 0, 65535]).buffer;
  const h = decodeHeights(buf, 2, ENC);
  expect(Array.from(h).map((v) => +v.toFixed(2))).toEqual([0, 20, -100, 1210.7]);
});
test("decodeHeights reads little-endian bytes", () => {
  const buf = new Uint8Array([0x88, 0x13]).buffer; // 0x1388 = 5000
  expect(decodeHeights(buf, 1, ENC)[0]).toBeCloseTo(0);
});
test("decodeHeights rejects truncated file", () =>
  expect(() => decodeHeights(new ArrayBuffer(6), 2, ENC)).toThrow(/expected 8 bytes, got 6/));
test("sampleHeight interpolates and clamps", () => {
  const h = new Float32Array([0, 10, 20, 30]); // 2x2, spacing 1
  expect(sampleHeight(h, 2, 1, 0.5, 0.5)).toBeCloseTo(15);
  expect(sampleHeight(h, 2, 1, -5, -5)).toBe(0);
  expect(sampleHeight(h, 2, 1, 9, 9)).toBe(30);
});
