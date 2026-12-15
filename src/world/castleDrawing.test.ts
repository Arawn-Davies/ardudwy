import { describe, expect, test } from "vitest";
import type { CastleGrid } from "./castlePlan";
import { MERLON_HEIGHT, type Tower, dressCastle } from "./castleDrawing";

const flat = () => 0;

/** A grid of `n` by `n` half-metre cells round (0, 0), each cell's height from `at` (NaN: none). */
function grid(n: number, at: (x: number, z: number) => number): CastleGrid {
  const cell = 0.5, x = -(n * cell) / 2, z = -(n * cell) / 2;
  const heights = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) heights[j * n + i] = at(x + (i + 0.5) * cell, z + (j + 0.5) * cell);
  return { x, z, cols: n, rows: n, cell, heights };
}

/** The dressing's vertices, in the world (x, y, z) with their normals. */
function vertices(g: CastleGrid, d: { positions: Float32Array; normals: Float32Array }) {
  const out: { x: number; y: number; z: number; nx: number; ny: number; nz: number }[] = [];
  for (let k = 0; k < d.positions.length; k += 3)
    out.push({ x: g.x + d.positions[k], y: d.positions[k + 1], z: g.z + d.positions[k + 2], nx: d.normals[k], ny: d.normals[k + 1], nz: d.normals[k + 2] });
  return out;
}

const drum: Tower = { name: "a drum", source: "test", x: 0, z: 0, radius: 5.2 };

describe("the castle's drawing (castleDrawing.ts)", () => {
  test("a drum stands where its tower is: the survey's cells in it hidden, its wall round at the tower's radius", () => {
    const g = grid(40, (x, z) => (Math.hypot(x, z) < 5 ? 20 : NaN));
    const d = dressCastle(g, [drum], flat);
    let inDisc = 0, hidden = 0;
    for (let k = 0; k < g.heights.length; k++) {
      if (!Number.isNaN(g.heights[k])) inDisc++;
      if (d.hidden[k]) hidden++;
    }
    expect(hidden).toBe(inDisc);
    // (its wall: every vertex facing outwards and level below the top, at the radius, or the string course's
    // and the batter's few centimetres beyond it)
    const wall = vertices(g, d).filter((v) => Math.abs(v.ny) < 0.5 && v.y < 19.9 && v.y > 0.5 && v.nx * v.x + v.nz * v.z > 0);
    expect(wall.length).toBeGreaterThan(50);
    for (const v of wall) {
      const r = Math.hypot(v.x, v.z);
      expect(r).toBeGreaterThan(drum.radius - 1e-3);
      expect(r).toBeLessThan(drum.radius + 0.35);
    }
    // (from below the ground to its battlements on its top)
    const ys = vertices(g, d).map((v) => v.y);
    expect(Math.min(...ys)).toBeLessThan(0);
    expect(Math.max(...ys)).toBeCloseTo(20 + MERLON_HEIGHT, 3);
  });

  test("a drum's top is round, not the survey's squares: its top edge on the circle all the way round", () => {
    const g = grid(40, (x, z) => (Math.hypot(x, z) < 5 ? 20 : NaN));
    const top = vertices(g, dressCastle(g, [drum], flat)).filter((v) => Math.abs(v.y - 20) < 1e-3 && v.ny > 0.9);
    const angles = new Set(top.filter((v) => Math.abs(Math.hypot(v.x, v.z) - drum.radius) < 1e-3).map((v) => Math.round((Math.atan2(v.z, v.x) * 180) / Math.PI)));
    expect(angles.size).toBeGreaterThanOrEqual(24);
  });

  test("a hollow tower keeps its floor: the low cells inside it are left to the survey", () => {
    const g = grid(40, (x, z) => (Math.hypot(x, z) < 3 ? 5 : Math.hypot(x, z) < 5 ? 20 : NaN));
    const d = dressCastle(g, [drum], flat);
    for (let k = 0; k < g.heights.length; k++) if (g.heights[k] === 5) expect(d.hidden[k]).toBe(0);
    // (and its inside wall drawn, facing in, from its top down)
    const inner = vertices(g, d).filter((v) => Math.abs(v.ny) < 0.5 && Math.hypot(v.x, v.z) < 4.5 && v.nx * v.x + v.nz * v.z < 0);
    expect(inner.length).toBeGreaterThan(20);
    expect(Math.min(...inner.map((v) => v.y))).toBeCloseTo(5, 3);
    expect(Math.max(...inner.map((v) => v.y))).toBeCloseTo(20, 3);
  });

  test("a stair turret over a drum is drawn round, as a small drum of its own", () => {
    const g = grid(40, (x, z) => (Math.hypot(x - 2.5, z) < 1.2 ? 24 : Math.hypot(x, z) < 5 ? 20 : NaN));
    const d = dressCastle(g, [drum], flat);
    for (let k = 0; k < g.heights.length; k++) if (g.heights[k] === 24) expect(d.hidden[k]).toBe(1);
    const up = vertices(g, d).filter((v) => v.y > 20 + MERLON_HEIGHT + 0.1);
    expect(up.length).toBeGreaterThan(20);
    for (const v of up) expect(Math.hypot(v.x - 2.5, v.z)).toBeLessThan(1.6);
    expect(Math.max(...up.map((v) => v.y))).toBeCloseTo(24 + MERLON_HEIGHT, 3);
  });

  test("battlements along the outer edges of high walls, merlons and gaps, and none along their inner edges", () => {
    // (a square of curtain walls 1.5 m thick and 12 m high round a 10 m courtyard)
    const g = grid(40, (x, z) => (Math.max(Math.abs(x), Math.abs(z)) < 6.5 && Math.max(Math.abs(x), Math.abs(z)) > 5 ? 12 : NaN));
    const d = dressCastle(g, [], flat);
    const up = vertices(g, d).filter((v) => v.y > 12 + 1e-3);
    expect(up.length).toBeGreaterThan(0);
    for (const v of up) expect(Math.max(Math.abs(v.x), Math.abs(v.z))).toBeGreaterThan(5.9);
    // (the north wall's merlons: more than one, so gaps between)
    const north = up.filter((v) => v.z < -5.9 && Math.abs(v.x) < 4).map((v) => v.x);
    const runs = new Set(north.map((x) => Math.floor((x + 100) / 1.5)));
    expect(runs.size).toBeGreaterThan(3);
    for (let k = 0; k < g.heights.length; k++) expect(d.hidden[k]).toBe(0);
  });

  test("an open tower (no cells inside its wall) is drawn hollow to the ground", () => {
    const g = grid(40, (x, z) => (Math.hypot(x, z) < 3 ? NaN : Math.hypot(x, z) < 5 ? 20 : NaN));
    const inner = vertices(g, dressCastle(g, [drum], flat)).filter((v) => Math.abs(v.ny) < 0.5 && Math.hypot(v.x, v.z) < 4.5 && v.nx * v.x + v.nz * v.z < 0);
    expect(Math.min(...inner.map((v) => v.y))).toBeCloseTo(0, 3);
  });

  test("low masonry (a stair, a garden wall) gets no battlements", () => {
    const g = grid(20, (x) => (Math.abs(x) < 1 ? 3 : NaN));
    expect(dressCastle(g, [], flat).positions.length).toBe(0);
  });
});
