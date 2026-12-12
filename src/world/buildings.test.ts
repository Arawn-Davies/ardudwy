import { expect, test } from "vitest";
import { buildBuildingGeometries, parseBuildings } from "./buildings";

const sq = (pts: number[]) => ({ id: 1, base: 0, top: 6, points: pts });
const CCW = [0, 0, 10, 0, 10, 10, 0, 10];
const CW = [0, 0, 0, 10, 10, 10, 10, 0];
const L = [0, 0, 20, 0, 20, 10, 10, 10, 10, 20, 0, 20];

function facing(g: { getAttribute(n: string): any }, t: number): number {
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const a = [p.getX(t), p.getY(t), p.getZ(t)];
  const u = [p.getX(t + 1) - a[0], p.getY(t + 1) - a[1], p.getZ(t + 1) - a[2]];
  const v = [p.getX(t + 2) - a[0], p.getY(t + 2) - a[1], p.getZ(t + 2) - a[2]];
  return (
    (u[1] * v[2] - u[2] * v[1]) * n.getX(t) +
    (u[2] * v[0] - u[0] * v[2]) * n.getY(t) +
    (u[0] * v[1] - u[1] * v[0]) * n.getZ(t)
  );
}

function roofArea(g: { getAttribute(n: string): any }): number {
  const p = g.getAttribute("position");
  let area = 0;
  for (let t = 0; t < p.count; t += 3) {
    const ux = p.getX(t + 1) - p.getX(t);
    const uz = p.getZ(t + 1) - p.getZ(t);
    const vx = p.getX(t + 2) - p.getX(t);
    const vz = p.getZ(t + 2) - p.getZ(t);
    area += Math.abs(ux * vz - uz * vx) / 2;
  }
  return area;
}

test("parseBuildings accepts the pipeline format", () => {
  const b = parseBuildings({ buildings: [{ id: 7, base: 39.05, top: 47.5, points: CCW }] });
  expect(b).toEqual([{ id: 7, base: 39.05, top: 47.5, points: CCW }]);
});
test("parseBuildings rejects a footprint with fewer than three corners", () =>
  expect(() => parseBuildings({ buildings: [{ id: 7, base: 0, top: 5, points: [0, 0, 1, 1] }] })).toThrow(
    /buildings\[0\]\.points/,
  ));
test("parseBuildings rejects something that is not a building list", () =>
  expect(() => parseBuildings([])).toThrow(/buildings/));

test("a square building has four walls from below its base to its top", () => {
  const { walls } = buildBuildingGeometries([sq(CCW)], 0.5);
  expect(walls.getAttribute("position").count).toBe(4 * 6);
  walls.computeBoundingBox();
  const b = walls.boundingBox!;
  expect([b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]).toEqual([0, -0.5, 0, 10, 6, 10]);
});

test("its roof is flat at the top and covers the footprint", () => {
  const { roofs } = buildBuildingGeometries([sq(CCW)], 0.5);
  const p = roofs.getAttribute("position");
  expect(p.count).toBe(6);
  for (let i = 0; i < p.count; i++) expect(p.getY(i)).toBe(6);
  expect(roofArea(roofs)).toBeCloseTo(100);
});

test.each([["anticlockwise", CCW], ["clockwise", CW]])("walls face outwards for a %s footprint", (_n, pts) => {
  const { walls, roofs } = buildBuildingGeometries([sq(pts)], 0.5);
  const p = walls.getAttribute("position");
  const n = walls.getAttribute("normal");
  for (let t = 0; t < p.count; t += 3) {
    expect(facing(walls, t)).toBeGreaterThan(0);
    expect((p.getX(t) - 5) * n.getX(t) + (p.getZ(t) - 5) * n.getZ(t)).toBeGreaterThan(0);
  }
  for (let t = 0; t < roofs.getAttribute("position").count; t += 3) {
    expect(facing(roofs, t)).toBeGreaterThan(0);
    expect(roofs.getAttribute("normal").getY(t)).toBe(1);
  }
});

test("an L-shaped roof covers exactly the footprint", () => {
  const { roofs, walls } = buildBuildingGeometries([{ id: 2, base: 0, top: 4, points: L }], 0);
  expect(roofArea(roofs)).toBeCloseTo(300);
  expect(walls.getAttribute("position").count).toBe(6 * 6);
});

test("several buildings are merged", () => {
  const far = CCW.map((v, i) => (i % 2 === 0 ? v + 100 : v));
  const { walls, roofs } = buildBuildingGeometries([sq(CCW), sq(far)], 0.5);
  expect(walls.getAttribute("position").count).toBe(48);
  expect(roofs.getAttribute("position").count).toBe(12);
});
