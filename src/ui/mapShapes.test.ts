import { expect, test } from "vitest";
import { type MapShapes, SHAPES_BELOW, groundCells, paintShapes } from "./mapShapes";

/** A canvas that only writes down what's drawn: each fill, stroke and rectangle with its colour. */
function pen() {
  const drawn: { what: string; colour: string; width?: number; at: number[] }[] = [];
  let at: number[] = [];
  const g = {
    fillStyle: "", strokeStyle: "", lineWidth: 1, lineCap: "", lineJoin: "",
    beginPath: () => void (at = []), moveTo: (x: number, y: number) => void at.push(x, y), lineTo: (x: number, y: number) => void at.push(x, y),
    closePath() {}, save() {}, restore() {}, clip() {}, rect() {}, setLineDash() {},
    drawImage: (what: { name: string }, ...r: number[]) => void drawn.push({ what: what.name, colour: "", at: r }),
    fill: () => void drawn.push({ what: "fill", colour: g.fillStyle, at }),
    stroke: () => void drawn.push({ what: "stroke", colour: g.strokeStyle, width: g.lineWidth, at }),
    fillRect: (...r: number[]) => void drawn.push({ what: "rect", colour: g.fillStyle, at: r }),
  };
  return { g: g as unknown as CanvasRenderingContext2D, drawn };
}
const town: MapShapes = {
  roads: [
    { id: "1", kind: "primary", width: 8, points: [0, 0, 500, 0] },
    { id: "2", kind: "footway", width: 2, points: [0, 100, 500, 100] },
    { id: "3", kind: "primary", width: 8, points: [50_000, 0, 50_500, 0] },
  ],
  buildings: [{ points: [10, 10, 20, 10, 20, 20, 10, 20] }],
  water: [{ points: [200, 200, 300, 200, 300, 300] }],
  held: [{ x0: -4096, z0: 0, x1: 0, z1: 4096, ground: { name: "coast" } as unknown as CanvasImageSource }, { x0: 0, z0: 0, x1: 4096, z1: 4096 }],
  airfield: { aprons: [], strips: [], hangars: [] },
  lines: [],
};
const view = (range: number) => ({ centre: { x: 0, z: 0 }, range, size: 1000 });

test("the roads and houses themselves are drawn well past a kilometre across, over plain land where they're loaded", () => {
  const { g, drawn } = pen();
  paintShapes(g, town, view(1800));
  const strokes = drawn.filter((d) => d.what === "stroke" && d.at.length === 4);
  expect(strokes.map((d) => d.at[1]).sort()).toEqual([500, 500 + (100 * 1000) / 1800].sort()); // (the far one isn't in view)
  expect(drawn.some((d) => d.what === "fill" && d.at.length === 8)).toBe(true); // (the house)
  // plain ground under them inland; a square of the coast has its own, sea and all, over the square
  expect(drawn.filter((d) => d.what === "rect").map((d) => Math.round(d.at[0]))).toEqual([500]);
  expect(drawn.filter((d) => d.what === "coast").map((d) => d.at.map(Math.round))).toEqual([[500 - Math.round((4096 * 1000) / 1800), 500, 2276, 2276]]);
});

test("far out, no footpaths, then no houses; and all of it stops where the picture will do", () => {
  const seen = (range: number) => {
    const { g, drawn } = pen();
    paintShapes(g, town, view(range));
    return { ways: drawn.filter((d) => d.what === "stroke" && d.at.length === 4).length, house: drawn.some((d) => d.what === "fill" && d.at.length === 8) };
  };
  expect(seen(4000)).toEqual({ ways: 1, house: true });
  expect(seen(8000)).toEqual({ ways: 1, house: false });
  expect(SHAPES_BELOW).toBeGreaterThanOrEqual(8000);
});

test("a square's ground: the sea where it's at or below its level, with the coast along it", () => {
  // a 64 m square, 16 m a cell, rising from the sea eastward
  const cells = groundCells({ x0: 0, z0: 0, x1: 64, z1: 64 }, (x) => x / 10 - 3, 0)!;
  expect([...cells.slice(0, 4)]).toEqual([1, 1, 2, 0]);
  expect(groundCells({ x0: 64, z0: 0, x1: 128, z1: 64 }, (x) => x / 10 - 3, 0)).toBeUndefined(); // (no sea in it: plain land)
});
