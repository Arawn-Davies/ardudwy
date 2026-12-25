import { expect, test } from "vitest";
import { CellMarks } from "./cellMarks";

test("half-metre squares marked and asked for, either side of nought and far off", () => {
  const m = new CellMarks();
  for (const [x, z] of [[0, 0], [-0.5, 10], [255.5, 256], [131072.5, -36000]]) m.add(x, z);
  for (const [x, z] of [[0.1, -0.1], [-0.5, 10.2], [255.6, 256], [131072.5, -36000]]) expect(m.has(x, z)).toBe(true);
  for (const [x, z] of [[0.5, 0], [0, 10], [255.5, 0], [-131072.5, 36000]]) expect(m.has(x, z)).toBe(false);
  m.clear();
  expect(m.has(0, 0)).toBe(false);
});

test("a county of pavements: more squares than a Set can hold (16.7 million)", () => {
  const m = new CellMarks();
  for (let x = 0; x < 2100; x += 0.5) for (let z = 0; z < 2100; z += 0.5) m.add(x, z);
  expect(m.has(2099.5, 2099.5)).toBe(true);
  expect(m.has(2100, 2099.5)).toBe(false);
});
