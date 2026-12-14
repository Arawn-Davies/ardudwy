import { describe, expect, it, test } from "vitest";
import { buildStructureGeometry, fillDropouts } from "./structures";

const E = NaN; // empty cell

test("one cell becomes a column with a top and four walls", () => {
  const g = buildStructureGeometry(new Float32Array([10]), 1, 1, 1, () => 0);
  expect(g.getAttribute("position").count).toBe(5 * 6);
  g.computeBoundingBox();
  const b = g.boundingBox!;
  expect([b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]).toEqual([0, 0, 0, 1, 10, 1]);
});

test("walls between two columns only cover the step", () => {
  // heights 10 and 6 side by side: 2 tops, 6 outer walls, 1 step wall from 6 to 10
  const g = buildStructureGeometry(new Float32Array([10, 6]), 2, 1, 1, () => 0);
  expect(g.getAttribute("position").count).toBe(9 * 6);
});

test("equal neighbours share no wall", () => {
  const g = buildStructureGeometry(new Float32Array([10, 10]), 2, 1, 1, () => 0);
  expect(g.getAttribute("position").count).toBe(8 * 6);
});

test("empty cells produce nothing and expose their neighbours' walls", () => {
  const g = buildStructureGeometry(new Float32Array([E, 10, E]), 3, 1, 1, () => 0);
  expect(g.getAttribute("position").count).toBe(5 * 6);
  g.computeBoundingBox();
  expect([g.boundingBox!.min.x, g.boundingBox!.max.x]).toEqual([1, 2]);
});

test("outer walls go down to the base under each cell", () => {
  const g = buildStructureGeometry(new Float32Array([10]), 1, 1, 1, () => 3);
  g.computeBoundingBox();
  expect(g.boundingBox!.min.y).toBe(3);
});

test("faces point outwards", () => {
  const g = buildStructureGeometry(new Float32Array([10]), 1, 1, 1, () => 0);
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  for (let i = 0; i < p.count; i++) {
    // from the column's centre line, every face normal points away
    const out = (p.getX(i) - 0.5) * n.getX(i) + (p.getZ(i) - 0.5) * n.getZ(i) + n.getY(i);
    expect(out).toBeGreaterThan(0);
  }
});

test("cell size scales the footprint", () => {
  const g = buildStructureGeometry(new Float32Array([10, 10, 10, 10]), 2, 2, 3, () => 0);
  g.computeBoundingBox();
  expect([g.boundingBox!.max.x, g.boundingBox!.max.z]).toEqual([6, 6]);
});

test("a structure with no cells gives an empty geometry", () => {
  const g = buildStructureGeometry(new Float32Array([E, E]), 2, 1, 1, () => 0);
  expect(g.getAttribute("position").count).toBe(0);
});

test("rows run along +z and columns along +x", () => {
  // 1 column x 2 rows, only the second row filled
  const g = buildStructureGeometry(new Float32Array([E, 10]), 1, 2, 1, () => 0);
  g.computeBoundingBox();
  const b = g.boundingBox!;
  expect([b.min.x, b.max.x, b.min.z, b.max.z]).toEqual([0, 1, 1, 2]);
});

test("triangles are wound to match their normals", () => {
  const g = buildStructureGeometry(new Float32Array([10, 6, E, 8, 12, 3]), 3, 2, 1, () => 0);
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  for (let t = 0; t < p.count; t += 3) {
    const [ax, ay, az] = [p.getX(t), p.getY(t), p.getZ(t)];
    const [ux, uy, uz] = [p.getX(t + 1) - ax, p.getY(t + 1) - ay, p.getZ(t + 1) - az];
    const [vx, vy, vz] = [p.getX(t + 2) - ax, p.getY(t + 2) - ay, p.getZ(t + 2) - az];
    const facing =
      (uy * vz - uz * vy) * n.getX(t) + (uz * vx - ux * vz) * n.getY(t) + (ux * vy - uy * vx) * n.getZ(t);
    expect(facing).toBeGreaterThan(0);
  }
});

describe("fillDropouts: one-cell gaps in the castle's heights (the survey's dropouts)", () => {
  it("fills a cell missing between two on either side, from them", () => {
    // a wall three cells long, its middle missing
    const h = new Float32Array([63, NaN, 64]);
    fillDropouts(h, 3, 1);
    expect(h[1]).toBeCloseTo(63.5);
  });
  it("fills a row missing across a wall (north and south of it)", () => {
    const h = new Float32Array([63, 63, NaN, NaN, 64, 64]); // 2 wide, 3 deep: the middle row gone
    fillDropouts(h, 2, 3);
    expect(Array.from(h)).toEqual([63, 63, 63.5, 63.5, 64, 64]);
  });
  it("leaves a gap wider than a cell (a real opening) and the edges alone", () => {
    const h = new Float32Array([63, NaN, NaN, 64, NaN]);
    fillDropouts(h, 5, 1);
    expect(Number.isNaN(h[1]) && Number.isNaN(h[2]) && Number.isNaN(h[4])).toBe(true);
  });
});

test("a passage cell (a path through the wall) is open below its lintel: masonry above, an underside, the sides showing", () => {
  // three cells in a row, all 10 high; the middle open below 3 m (a path through)
  const g = buildStructureGeometry(new Float32Array([10, 10, 10]), 3, 1, 1, () => 0, (i) => (i === 1 ? 3 : undefined));
  // 3 tops; the outer west and east walls; the two inner walls under the lintel (0 to 3); the passage's
  // underside; north and south walls of all three (the middle one from 3 up)
  expect(g.getAttribute("position").count).toBe(14 * 6);
  const pos = g.getAttribute("position"), nor = g.getAttribute("normal");
  let underside = 0;
  for (let k = 0; k < pos.count; k++) if (nor.getY(k) === -1 && pos.getY(k) === 3) underside++;
  expect(underside).toBe(6);
  // nothing of the middle cell below its lintel
  for (let k = 0; k < pos.count; k++) if (pos.getX(k) > 1 && pos.getX(k) < 2) expect(pos.getY(k)).toBeGreaterThanOrEqual(3);
});
