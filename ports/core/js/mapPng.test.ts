import { inflateSync } from "node:zlib";
import { expect, test } from "vitest";
import { encodePng } from "./mapPng";

test("the map comes out as a PNG a browser reads: signature, IHDR of its size (8-bit RGB), its rows unfiltered", () => {
  const rgb = new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 10, 20, 30, 40, 50, 60, 70, 80, 90]); // 3 x 2
  const png = encodePng(rgb, 3, 2);
  expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  expect(new TextDecoder().decode(png.subarray(12, 16))).toBe("IHDR");
  expect([view.getUint32(16), view.getUint32(20), png[24], png[25]]).toEqual([3, 2, 8, 2]);
  // IHDR's CRC (over its type and data), as any reader checks it
  expect(view.getUint32(29) >>> 0).toBe(crcOf(png.subarray(12, 29)));
  const idatLen = view.getUint32(33);
  expect(new TextDecoder().decode(png.subarray(37, 41))).toBe("IDAT");
  const raw = inflateSync(png.subarray(41, 41 + idatLen));
  expect([...raw]).toEqual([0, ...rgb.subarray(0, 9), 0, ...rgb.subarray(9)]);
  expect(new TextDecoder().decode(png.subarray(png.length - 8, png.length - 4))).toBe("IEND");
});

function crcOf(bytes: Uint8Array): number {
  let c = ~0;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}
