import { expect, test } from "vitest";
import { sinkUnder } from "./sinkBackdrop";

// a backdrop of 9 x 9 samples 100 m apart, its corner at (-400, -400), 50 m high everywhere
const flat = () => new Float32Array(81).fill(50);
const grid = { samples: 9, spacing: 100, x0: -400, z0: -400 };
// one tile, 256 m square at (0, 0), its 17 x 17 ground 40 m high but for one point of 10 m in its north-west corner
const ground = (low = 10) => {
  const h = new Uint16Array(17 * 17).fill((40 + 100) / 0.02);
  h[0] = (low + 100) / 0.02;
  return h;
};
const height = { scale: 0.02, offset: -100 };

test("the distant ground drops below a tile laid over it: 5 m under the lowest of it within a sample's reach", () => {
  const h = flat();
  expect(sinkUnder(h, grid, [{ tx: 0, tz: 0 }], ground(), 17, 256, height)).toEqual({ i0: 3, j0: 3, i1: 7, j1: 7 });
  const at = (x: number, z: number) => h[((z + 400) / 100) * 9 + (x + 400) / 100];
  expect(at(0, 0)).toBeCloseTo(5, 3); // (over the low point)
  expect(at(100, 100)).toBeCloseTo(5, 3); // (within a sample of it: the slope between them would come through)
  expect(at(200, 200)).toBeCloseTo(35, 3); // (over the rest of it)
  expect(at(300, 300)).toBeCloseTo(35, 3); // (just past its edge)
  expect(at(400, 400)).toBe(50); // (well clear of it)
  expect(at(-200, 0)).toBe(50);
});

test("already below it, it's left as it is", () => {
  const h = new Float32Array(81).fill(-20);
  expect(sinkUnder(h, grid, [{ tx: 0, tz: 0 }], ground(), 17, 256, height)).toBeUndefined();
  expect([...new Set(h)]).toEqual([-20]);
});

test("a tile past its edge does nothing to it", () => {
  const h = flat();
  expect(sinkUnder(h, grid, [{ tx: 40, tz: 0 }], ground(), 17, 256, height)).toBeUndefined();
});
