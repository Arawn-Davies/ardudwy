import { describe, expect, it } from "vitest";
import { FILLS, LINES, areaUnder, clipLine, clipTriangle, decodeCell, mapCells } from "./mapVector";

const area = (t: number[]) => {
  let a = 0;
  for (let i = 0; i < t.length; i += 6) a += Math.abs((t[i + 2] - t[i]) * (t[i + 5] - t[i + 1]) - (t[i + 4] - t[i]) * (t[i + 3] - t[i + 1])) / 2;
  return a;
};
const RECT = { x0: 0, z0: 0, x1: 10, z1: 10 };

describe("the map in shapes, cut into cells", () => {
  it("cuts a triangle to its cell, losing none of what's inside", () => {
    expect(area(clipTriangle([0, 0, 20, 0, 0, 20], RECT))).toBeCloseTo(100);
    expect(area(clipTriangle([-5, 2, 5, 2, 0, 7], RECT))).toBeCloseTo(12.5);
    expect(clipTriangle([20, 20, 30, 20, 20, 30], RECT)).toEqual([]);
  });

  it("cuts a line to its cell", () => {
    expect(clipLine(-10, 5, 20, 5, RECT)).toEqual([0, 5, 10, 5]);
    expect(clipLine(-10, 5, -2, 5, RECT)).toBeUndefined();
    expect(clipLine(2, 2, 3, 3, RECT)).toEqual([2, 2, 3, 3]);
  });

  it("finds the ground under a level between its samples, not at them, and the line along it", () => {
    // a beach falling to the east: 2 m at x = 0, -2 m at x = 40; the sea at 0 m starts half way
    const { fill, edge } = areaUnder({ samples: 5, step: 10, at: (c) => 2 - c, level: 0 });
    expect(area(fill)).toBeCloseTo(20 * 40);
    expect(Math.min(...fill.filter((_, i) => i % 2 === 0))).toBeCloseTo(20);
    for (let i = 0; i < edge.length; i += 2) expect(edge[i]).toBeCloseTo(20);
    let length = 0;
    for (let i = 0; i < edge.length; i += 4) length += Math.hypot(edge[i + 2] - edge[i], edge[i + 3] - edge[i + 1]);
    expect(length).toBeCloseTo(40);
  });

  it("all under is one square; none under, nothing", () => {
    expect(areaUnder({ samples: 5, step: 10, at: () => -1, level: 0 })).toEqual({ fill: [0, 0, 40, 0, 40, 40, 0, 0, 40, 40, 0, 40], edge: [] });
    expect(areaUnder({ samples: 5, step: 10, at: () => 1, level: 0 })).toEqual({ fill: [], edge: [] });
  });

  const world = {
    tileSize: 256,
    tiles: [{ tx: 0, tz: 0 }, { tx: 1, tz: 0 }],
    roads: [
      { kind: "residential", width: 6, points: [100, 100, 500, 100] },
      { kind: "footway", width: 2, points: [10, 10, 20, 10] },
    ],
    buildings: [{ points: [240, 20, 270, 20, 270, 40, 240, 40] }], // across the two cells
    water: [{ points: [20, 150, 120, 150, 120, 250, 20, 250], holes: [[60, 190, 80, 190, 80, 210, 60, 210]] }],
    seaLevel: 0,
    height: () => 10,
    cover: () => 0,
    woods: 5,
    sand: 7,
  };

  it("puts every shape in the cells it's in, to a few centimetres", () => {
    const cells = [...mapCells(world, { cell: 256, step: 8, detail: true })].map((c) => ({ ...c, ...decodeCell(c.bytes, c.cx, c.cz, 256) }));
    expect(cells.map((c) => [c.cx, c.cz])).toEqual([[0, 0], [1, 0]]);
    const total = (layer: number) => cells.reduce((s, c) => s + area(c.fills[layer]), 0);
    expect(total(FILLS.land)).toBeCloseTo(2 * 256 * 256, 0);
    expect(total(FILLS.building)).toBeCloseTo(600, 0);
    expect(area(cells[0].fills[FILLS.building])).toBeCloseTo(320, 0);
    expect(total(FILLS.water)).toBeCloseTo(100 * 100 - 20 * 20, 0); // (its island is land)
    const roads = cells.flatMap((c) => c.lines[LINES.road]);
    expect(roads.map((r) => r.width)).toEqual([6, 6]);
    expect(roads.reduce((s, r) => s + Math.hypot(r.bx - r.ax, r.bz - r.az), 0)).toBeCloseTo(400, 0);
    expect(cells[0].lines[LINES.small]).toHaveLength(1);
  });

  it("far out: no paths, no single houses, but the built-up ground", () => {
    const row = Array.from({ length: 30 }, (_, k) => ({ points: [k * 16, 20, k * 16 + 12, 20, k * 16 + 12, 60, k * 16, 60] }));
    const roads = [...world.roads, { kind: "primary", width: 7, points: [100, 200, 500, 200] }];
    const [c] = [...mapCells({ ...world, roads, buildings: row }, { cell: 2048, step: 32, detail: false })];
    const got = decodeCell(c.bytes, c.cx, c.cz, 2048);
    expect(got.lines[LINES.small].map((l) => l.width)).toEqual([6]); // (the street: thinner than the main road)
    expect(got.lines[LINES.outline]).toHaveLength(0);
    expect(got.lines[LINES.road].map((l) => l.width)).toEqual([7]);
    expect(area(got.fills[FILLS.building])).toBeCloseTo(480 * 32);
  });
});
