import { describe, expect, it } from "vitest";
import { harlechPlan as HARLECH } from "../../regions/gogledd-cymru/content/structures";
import { type CastleGrid, type Opening, type Stair, type Walk, MAX_RISE, archOver, carveWalks, layStairs, refine } from "./castlePlan";

/** A grid of `cols` by `rows` cells of `cell` metres at (x, z), every cell `top` high (NaN: none). */
const grid = (cols: number, rows: number, cell: number, top: (i: number, j: number) => number, x = 0, z = 0): CastleGrid => ({
  x,
  z,
  cols,
  rows,
  cell,
  heights: Float32Array.from({ length: cols * rows }, (_, k) => top(k % cols, Math.floor(k / cols))),
});
const flat = () => 0;

describe("refine: the castle's grid at half the cell (arches and stairs need the finer steps)", () => {
  it("each cell becomes four of the same height", () => {
    const g = refine(grid(2, 1, 1, (i) => (i === 0 ? 5 : NaN)));
    expect([g.cols, g.rows, g.cell]).toEqual([4, 2, 0.5]);
    expect(Array.from(g.heights)).toEqual([5, 5, NaN, NaN, 5, 5, NaN, NaN]);
  });
});

describe("archOver: an opening through the masonry, arched", () => {
  // a wall 10 m high, 4 m thick (z 0..4) and 10 m long (x 0..10), in 0.5 m cells; a passage 2 m wide through it
  // along x = 5, springing at 3 m, its crown at 4 m
  const wall = () => grid(20, 8, 0.5, () => 10);
  const passage: Opening = { name: "test", source: "test", from: { x: 5, z: -1 }, to: { x: 5, z: 5 }, width: 2, springing: 3, crown: 4 };
  it("raises the masonry over it to the arch: highest at the middle, the springing at its sides", () => {
    const g = wall();
    const bottoms = archOver(g, [passage], flat);
    const at = (x: number, z: number) => bottoms[Math.floor(z / 0.5) * g.cols + Math.floor(x / 0.5)];
    expect(at(5.1, 2)).toBeGreaterThan(3.9); // (the middle: by the crown)
    expect(at(4.1, 2)).toBeGreaterThan(3); // (towards a side: lower)
    expect(at(4.1, 2)).toBeLessThan(at(5.1, 2));
    expect(at(3.5, 2)).toBe(-Infinity); // (beside it: masonry to the ground)
    expect(at(5.1, 2)).toBe(at(4.9, 2)); // (symmetrical)
  });
  it("cuts straight through masonry too low to carry it (nothing over the opening there)", () => {
    const g = grid(20, 8, 0.5, () => 3.5);
    archOver(g, [passage], flat);
    expect(Number.isNaN(g.heights[4 * g.cols + 10])).toBe(true);
  });
  it("is measured from the ground under it", () => {
    const g = wall();
    const bottoms = archOver(g, [passage], () => 2);
    expect(bottoms[4 * g.cols + 10]).toBeGreaterThan(5.9);
  });
});

describe("layStairs: open stairs against the walls, up to the wall-walk", () => {
  // the ground at 0; a wall along x 8..10 (top 6), and an empty court west of it
  const court = () => grid(20, 40, 0.5, (i) => (i >= 16 ? 6 : NaN));
  const stair: Stair = { name: "test", source: "test", flights: [{ from: { x: 7.5, z: 0.25 }, towards: "south", treads: 20 }], width: 1, arrives: { x: 9, z: 10 } };
  it("climbs to the wall-walk's height in even risers of a step or less", () => {
    const g = court();
    layStairs(g, [stair], flat);
    const treads = Array.from({ length: 20 }, (_, k) => g.heights[Math.floor((0.25 + k * 0.5) / 0.5) * g.cols + 15]);
    expect(treads[19]).toBeCloseTo(6, 5);
    for (let k = 1; k < treads.length; k++) expect(treads[k] - treads[k - 1]).toBeCloseTo(0.3, 5);
    expect(treads[0]).toBeCloseTo(0.3, 5);
  });
  it("never cuts the masonry it stands against, and is as wide as it says", () => {
    const g = court();
    layStairs(g, [stair], flat);
    for (let j = 0; j < 40; j++) expect(g.heights[j * g.cols + 16]).toBe(6);
    expect(Number.isNaN(g.heights[2 * g.cols + 13])).toBe(true); // (x 6.5..7: beyond its metre)
    expect(g.heights[2 * g.cols + 14]).toBeGreaterThan(0); // (x 7..7.5: in it)
  });
  it("is the stair where it's laid: the survey's rougher copy of it, inside its footprint, replaced by even treads", () => {
    const g = court();
    for (let j = 0; j < 40; j++) g.heights[j * g.cols + 15] = 3; // (a lump the survey shows where the stair is)
    layStairs(g, [stair], flat);
    expect(g.heights[Math.floor(0.25 / 0.5) * g.cols + 15]).toBeCloseTo(0.3, 5);
    expect(g.heights[Math.floor(4.75 / 0.5) * g.cols + 15]).toBeCloseTo(3, 5);
  });
  it("turns at a landing: a second flight carries on level from the first, then climbs", () => {
    const g = grid(40, 40, 0.5, () => NaN);
    for (let i = 0; i < 40; i++) g.heights[39 * g.cols + i] = 12; // a wall along the south edge, top 12
    const turning: Stair = {
      name: "turning",
      source: "test",
      width: 1,
      flights: [
        { from: { x: 19.5, z: 0.25 }, towards: "south", treads: 20 },
        { from: { x: 18.75, z: 18.5 }, towards: "west", treads: 20 },
      ],
      arrives: { x: 5, z: 19.75 },
    };
    layStairs(g, [turning], flat);
    // 40 treads, the second flight's first a landing (level with the first flight's last): 39 risers to 12 m
    const rise = 12 / 39;
    const first = g.heights[Math.floor(9.75 / 0.5) * g.cols + 39];
    const landing = g.heights[Math.floor(18.5 / 0.5) * g.cols + Math.floor(18.75 / 0.5)];
    const next = g.heights[Math.floor(18.5 / 0.5) * g.cols + Math.floor(18.25 / 0.5)];
    expect(first).toBeCloseTo(20 * rise, 5);
    expect(landing, "a landing at the turn").toBeCloseTo(20 * rise, 5);
    expect(next).toBeCloseTo(21 * rise, 5);
  });
  it("refuses a stair too steep to walk up (more than a step in a tread)", () => {
    const g = court();
    expect(() => layStairs(g, [{ ...stair, flights: [{ ...stair.flights[0], treads: 10 }] }], flat)).toThrow(/steep/);
  });
});

describe("carveWalks: the wall-walk, level behind its parapet", () => {
  // a curtain 4 m thick (z 0..4), 10 m long, its surveyed top bumpy (9.5 to 10.5)
  const curtain = () => grid(20, 8, 0.5, (i, j) => 10 + ((i + j) % 3) * 0.5 - 0.5);
  const walk: Walk = { name: "test", source: "test", from: { x: 0, z: 1.25 }, to: { x: 10, z: 1.25 }, width: 2.5, parapet: 1 };
  it("levels its strip a parapet's height under the wall's (median) top, and leaves the parapet", () => {
    const g = curtain();
    carveWalks(g, [walk]);
    for (let i = 0; i < 20; i++) for (const j of [0, 1, 2, 3, 4]) expect(g.heights[j * g.cols + i]).toBe(9); // (z 0..2.5)
    expect(g.heights[6 * g.cols + 3]).toBeGreaterThanOrEqual(9.5); // (the parapet, z 3..4: as surveyed)
  });
});

describe("the plan of Harlech (docs/castle-reference.md)", () => {
  it("has the gate passage, the north postern, the wall-walks and the stair up to them, each with its source", () => {
    expect(HARLECH.openings.map((o) => o.name)).toEqual(expect.arrayContaining(["the gate passage", "the north postern"]));
    expect(HARLECH.stairs.length).toBeGreaterThan(0);
    expect(HARLECH.walks.length).toBeGreaterThan(0);
    for (const o of [...HARLECH.openings, ...HARLECH.stairs, ...HARLECH.walks]) expect(o.source.length).toBeGreaterThan(10);
  });
  it("climbs in risers no higher than the walker takes as a step", () => {
    expect(MAX_RISE).toBeLessThanOrEqual(0.33);
  });
});
