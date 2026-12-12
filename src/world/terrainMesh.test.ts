import { expect, test } from "vitest";
import { buildTerrainGeometry } from "./terrainMesh";

test("geometry vertex and triangle counts at stride 2", () => {
  const g = buildTerrainGeometry(new Float32Array(257 * 257), 257, 1, 2);
  expect(g.getAttribute("position").count).toBe(129 * 129);
  expect(g.getIndex()!.count).toBe(128 * 128 * 6);
});

test("geometry places heights on Y and spans the full tile", () => {
  const h = new Float32Array(9).fill(5); // 3x3
  const p = buildTerrainGeometry(h, 3, 128, 1).getAttribute("position");
  expect([p.getX(8), p.getY(8), p.getZ(8)]).toEqual([256, 5, 256]);
});

test("strided geometry takes heights from the right samples", () => {
  const h = new Float32Array(25).map((_, i) => i); // 5x5, value = index
  const p = buildTerrainGeometry(h, 5, 1, 2).getAttribute("position");
  // 3x3 vertices; vertex 4 is the centre sample (row 2, col 2) = index 12
  expect([p.getX(4), p.getY(4), p.getZ(4)]).toEqual([2, 12, 2]);
});

test("flat terrain normals point up", () => {
  const n = buildTerrainGeometry(new Float32Array(25), 5, 1, 1).getAttribute("normal");
  for (let i = 0; i < n.count; i++) {
    expect([n.getX(i), n.getY(i), n.getZ(i)]).toEqual([0, 1, 0]);
  }
});

test("stride that does not divide samples-1 throws", () =>
  expect(() => buildTerrainGeometry(new Float32Array(257 * 257), 257, 1, 3)).toThrow(/stride/));
