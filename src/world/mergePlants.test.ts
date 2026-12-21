import { expect, test } from "vitest";
import { mergePlants } from "./mergePlants";

test("each sector's plants (each in the map's order) merged into the map's order", () => {
  // three sectors; the map's plants 0..7 spread over them, each sector's in order
  const part = (ns: number[]) => ({ idx: Uint32Array.from(ns), plants: Float32Array.from(ns.flatMap((n) => [n, n * 10, n * 100])) });
  const out = mergePlants([part([1, 4, 7]), part([0, 5]), part([2, 3, 6])]);
  expect(Array.from(out)).toEqual([0, 1, 2, 3, 4, 5, 6, 7].flatMap((n) => [n, n * 10, n * 100]));
  expect(mergePlants([]).length).toBe(0);
  // a plant in two sectors (on an edge) once
  expect(Array.from(mergePlants([part([0, 2]), part([2, 3])]))).toEqual([0, 2, 3].flatMap((n) => [n, n * 10, n * 100]));
});
