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

test("a window of the grid keeps its place in the whole", () => {
  const h = new Float32Array(81).map((_, i) => i); // 9x9, value = index
  const g = buildTerrainGeometry(h, 9, 10, 2, { window: { i0: 4, j0: 2, ni: 4, nj: 6 } });
  const p = g.getAttribute("position");
  expect(p.count).toBe(3 * 4); // 3 columns (4, 6, 8) x 4 rows (2, 4, 6, 8)
  expect(g.getIndex()!.count).toBe(2 * 3 * 6);
  expect([p.getX(0), p.getY(0), p.getZ(0)]).toEqual([40, 2 * 9 + 4, 20]);
  expect([p.getX(11), p.getY(11), p.getZ(11)]).toEqual([80, 8 * 9 + 8, 80]);
});

test("a window that does not sit on the stride throws", () =>
  expect(() =>
    buildTerrainGeometry(new Float32Array(81), 9, 1, 2, { window: { i0: 1, j0: 0, ni: 4, nj: 4 } }),
  ).toThrow(/window/));

test("a skirt hangs below every edge, facing outwards", () => {
  const h = new Float32Array(25).fill(7); // 5x5
  const plain = buildTerrainGeometry(h, 5, 1, 1);
  const g = buildTerrainGeometry(h, 5, 1, 1, { skirt: 3 });
  const p = g.getAttribute("position");
  expect(p.count).toBe(25 + 4 * 5);
  expect(g.getIndex()!.count).toBe(plain.getIndex()!.count + 4 * 4 * 6);
  g.computeBoundingBox();
  expect([g.boundingBox!.min.y, g.boundingBox!.max.y]).toEqual([4, 7]);
  expect([g.boundingBox!.min.x, g.boundingBox!.max.x]).toEqual([0, 4]); // it hangs straight down

  const index = g.getIndex()!;
  for (let t = plain.getIndex()!.count; t < index.count; t += 3) {
    const [a, b, c] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    const u = [p.getX(b) - p.getX(a), p.getY(b) - p.getY(a), p.getZ(b) - p.getZ(a)];
    const v = [p.getX(c) - p.getX(a), p.getY(c) - p.getY(a), p.getZ(c) - p.getZ(a)];
    const nx = u[1] * v[2] - u[2] * v[1];
    const nz = u[0] * v[1] - u[1] * v[0];
    const mx = (p.getX(a) + p.getX(b) + p.getX(c)) / 3 - 2;
    const mz = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3 - 2;
    expect(nx * mx + nz * mz).toBeGreaterThan(0); // faces away from the tile's centre
  }
});

test("the top surface is unchanged by a skirt", () => {
  const h = new Float32Array(25).map((_, i) => i % 7);
  const plain = buildTerrainGeometry(h, 5, 1, 1).getAttribute("position");
  const skirted = buildTerrainGeometry(h, 5, 1, 1, { skirt: 3 }).getAttribute("position");
  for (let i = 0; i < plain.count * 3; i++) expect(skirted.array[i]).toBe(plain.array[i]);
});

test("a colour for each sample becomes the vertex colours, skirts included", () => {
  const h = new Float32Array(25).fill(3); // 5x5
  const colour = (i: number, j: number, out: number[]) => {
    out[0] = i / 10;
    out[1] = j / 10;
    out[2] = 0.5;
  };
  const g = buildTerrainGeometry(h, 5, 1, 2, { colour, skirt: 1 });
  const c = g.getAttribute("color");
  const p = g.getAttribute("position");
  expect(c.count).toBe(p.count);
  for (let v = 0; v < p.count; v++) {
    expect(c.getX(v)).toBeCloseTo(p.getX(v) / 10);
    expect(c.getY(v)).toBeCloseTo(p.getZ(v) / 10);
    expect(c.getZ(v)).toBeCloseTo(0.5);
  }
});

test("without a colour there is no colour attribute", () =>
  expect(buildTerrainGeometry(new Float32Array(25), 5, 1, 1).getAttribute("color")).toBeUndefined());
