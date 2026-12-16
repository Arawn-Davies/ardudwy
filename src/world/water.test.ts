import { describe, expect, it, test } from "vitest";
import { type Water, buildWaterGeometry, indexWater, WATER_LIFT, parseWater, waterSurface } from "./water";

const pond = { id: 3, level: 27.4, points: [0, 0, 10, 0, 10, 10, 0, 10] };

test("parseWater accepts the pipeline format", () =>
  expect(parseWater({ water: [pond] })).toEqual([pond]));
test("parseWater rejects water without a level", () =>
  expect(() => parseWater({ water: [{ id: 3, points: pond.points }] })).toThrow(/water\[0\]\.level/));
test("parseWater rejects something that is not a water list", () =>
  expect(() => parseWater({})).toThrow(/water/));

test("a pond is a flat sheet just above its level, facing up", () => {
  const g = buildWaterGeometry([pond], 0.05);
  const p = g.getAttribute("position");
  expect(p.count).toBe(6);
  let area = 0;
  for (let t = 0; t < p.count; t += 3) {
    const ux = p.getX(t + 1) - p.getX(t), uz = p.getZ(t + 1) - p.getZ(t);
    const vx = p.getX(t + 2) - p.getX(t), vz = p.getZ(t + 2) - p.getZ(t);
    expect(uz * vx - ux * vz).toBeGreaterThan(0); // front face up
    area += (uz * vx - ux * vz) / 2;
  }
  expect(area).toBeCloseTo(100);
  for (let i = 0; i < p.count; i++) expect(p.getY(i)).toBeCloseTo(27.45);
});

test("several ponds are merged", () => {
  const other = { id: 4, level: 5, points: [50, 50, 60, 50, 60, 60] };
  expect(buildWaterGeometry([pond, other], 0).getAttribute("position").count).toBe(9);
});

test("an island is left out of the water's sheet", () => {
  const lake = { id: 1, level: 5, points: [0, 0, 10, 0, 10, 10, 0, 10], holes: [[4, 4, 6, 4, 6, 6, 4, 6]] };
  const parsed = parseWater({ water: [lake] });
  expect(parsed[0].holes).toEqual(lake.holes);
  const g = buildWaterGeometry(parsed, 0);
  const pos = g.getAttribute("position");
  let area = 0;
  for (let t = 0; t < pos.count; t += 3) {
    const ax = pos.getX(t), az = pos.getZ(t), bx = pos.getX(t + 1), bz = pos.getZ(t + 1), cx = pos.getX(t + 2), cz = pos.getZ(t + 2);
    area += Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) / 2;
  }
  expect(area).toBeCloseTo(100 - 4, 5); // the lake less its island
});

describe("waterSurface: where the water is, the same answer in both games", () => {
  const lake: Water = { id: 1, level: 50, points: [0, 0, 100, 0, 100, 100, 0, 100], holes: [[40, 40, 60, 40, 60, 60, 40, 60]] };
  const index = indexWater([lake]);
  const sea = 0.4;
  it("the sea, over ground below its surface (a car stops, you swim), right to its edge", () => {
    expect(waterSurface(500, 500, -3, sea, index)).toBe(sea);
    expect(waterSurface(500, 500, sea - 0.1, sea, index), "(10 cm under: still the sea, not a beach)").toBe(sea);
    expect(waterSurface(500, 500, sea + 0.2, sea, index), "the beach").toBeUndefined();
  });
  it("a lake at its own level; dry on its island, and on ground standing well above its level", () => {
    expect(waterSurface(10, 10, 50, sea, index)).toBe(50);
    expect(waterSurface(50, 50, 50, sea, index), "the island").toBeUndefined();
    expect(waterSurface(10, 10, 51, sea, index), "(a bank inside its outline)").toBeUndefined();
    expect(waterSurface(150, 10, 50, sea, index)).toBeUndefined();
  });
  it("a lake is wet only where it's drawn: ground standing above its sheet (WATER_LIFT over its level) is bank, drawn over it", () => {
    expect(waterSurface(10, 10, 50 + WATER_LIFT - 0.01, sea, index), "(just under the sheet: water)").toBe(50);
    expect(waterSurface(10, 10, 50 + WATER_LIFT + 0.05, sea, index), "(ground over the sheet hides it: bank)").toBeUndefined();
    expect(waterSurface(10, 10, 50.3, sea, index), "(the reservoir's 35 such samples)").toBeUndefined();
  });
  it("a surge: the sea higher, over the low ground", () => {
    expect(waterSurface(500, 500, 1.2, sea + 1.5, index)).toBe(sea + 1.5);
  });
});
