import { expect, test } from "vitest";
import { buildRoadGeometry, parseRoads, surfaceOf } from "./roads";

const flat = () => 5;
const road = (points: number[], width = 4) => ({ id: "1:0", kind: "residential", width, points });

test("parseRoads accepts the pipeline format", () => {
  const roads = parseRoads({
    roads: [{ id: "5:0", kind: "path", width: 1, nameCy: "Llwybr", points: [0, 0, 9, 0] }],
  });
  expect(roads).toEqual([{ id: "5:0", kind: "path", width: 1, nameCy: "Llwybr", points: [0, 0, 9, 0] }]);
});
test("parseRoads keeps a road's number (A496) for the map", () =>
  expect(parseRoads({ roads: [{ id: "6:0", kind: "primary", width: 7, ref: "A496", points: [0, 0, 9, 0] }] })[0].ref).toBe("A496"));
test("parseRoads rejects a road with an odd number of coordinates", () =>
  expect(() => parseRoads({ roads: [{ id: "5:0", kind: "path", width: 1, points: [0, 0, 9] }] })).toThrow(
    /roads\[0\]\.points/,
  ));
test("parseRoads rejects something that is not a road list", () =>
  expect(() => parseRoads("<html>")).toThrow(/roads/));

test("a straight road becomes a ribbon of its width lifted above the ground", () => {
  const g = buildRoadGeometry([road([0, 0, 10, 0])], flat, 0.12);
  const p = g.getAttribute("position");
  expect(p.count).toBe(12); // cross-sections every 2 m: 0, 2, ... 10
  expect(g.getIndex()!.count).toBe(5 * 6);
  g.computeBoundingBox();
  const b = g.boundingBox!;
  expect([b.min.x, b.max.x, b.min.z, b.max.z]).toEqual([0, 10, -2, 2]);
  expect(b.min.y).toBeCloseTo(5.12);
  expect(b.max.y).toBeCloseTo(5.12);
});

test("ribbon triangles face up", () => {
  const g = buildRoadGeometry([road([0, 0, 10, 0]), road([0, 20, 0, 0])], flat, 0.1);
  const n = g.getAttribute("normal");
  for (let i = 0; i < n.count; i++) expect(n.getY(i)).toBeGreaterThan(0.99);
});

test("each edge of the ribbon follows the ground under it", () => {
  const slope = (_x: number, z: number) => z; // ground rises to the south
  const g = buildRoadGeometry([road([0, 0, 10, 0])], slope, 0);
  const p = g.getAttribute("position");
  const ys = new Set<number>();
  for (let i = 0; i < p.count; i++) ys.add(+(p.getY(i) - p.getZ(i)).toFixed(6));
  expect([...ys]).toEqual([0]);
});

test("several roads are merged into one geometry", () => {
  const g = buildRoadGeometry([road([0, 0, 4, 0]), road([100, 0, 104, 0])], flat, 0);
  expect(g.getAttribute("position").count).toBe(12);
  expect(g.getIndex()!.count).toBe(2 * 2 * 6);
});

test("a road with a zero-length segment is still drawn", () => {
  const g = buildRoadGeometry([road([0, 0, 0, 0, 4, 0])], flat, 0);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count * 3; i++) expect(Number.isFinite(p.array[i])).toBe(true);
  expect(g.getIndex()!.count).toBe(2 * 6);
});

test("surfaceOf groups road kinds", () => {
  expect(surfaceOf("primary")).toBe("paved");
  expect(surfaceOf("service")).toBe("paved");
  expect(surfaceOf("track")).toBe("track");
  expect(surfaceOf("steps")).toBe("path");
  expect(surfaceOf("footway")).toBe("path");
});

test("a road fitted between houses is drawn to its own half-widths either side (the pipeline's edges), not its kind's width", () => {
  // running +x: its left towards -z; at x 0 a metre left and two right, at x 10 two and a half either side
  const fitted = parseRoads({ roads: [{ id: "1:0", kind: "residential", width: 5, points: [0, 0, 10, 0], edges: [1, 2, 2.5, 2.5] }] })[0];
  expect(fitted.edges).toEqual([1, 2, 2.5, 2.5]);
  const pos = buildRoadGeometry([fitted], flat, 0).getAttribute("position");
  const at = (k: number) => ({ x: pos.getX(k), z: pos.getZ(k) });
  expect(at(0)).toEqual({ x: 0, z: -1 }); // (left, at the start)
  expect(at(1)).toEqual({ x: 0, z: 2 });
  const last = pos.count - 2;
  expect(at(last)).toEqual({ x: 10, z: -2.5 });
  expect(at(last + 1)).toEqual({ x: 10, z: 2.5 });
  // and between, between (the cross-section at x 4: its left 1 + 1.5 × 0.4 out)
  const k = [...Array(pos.count / 2).keys()].find((i) => Math.abs(at(i * 2).x - 4) < 1e-6)!;
  expect(at(k * 2).z).toBeCloseTo(-1.6);
  expect(() => parseRoads({ roads: [{ id: "x", kind: "residential", width: 5, points: [0, 0, 10, 0], edges: [1, 2] }] })).toThrow(/edges/);
});

test("a bridge's road is laid on its deck all the way, a way passing under it or not; the way under stays on the ground", () => {
  const ground = () => 2;
  const deck = () => 8;
  const over = { id: "a", kind: "primary", points: [0, 0, 40, 0], width: 7, bridge: true };
  const under = { id: "b", kind: "residential", points: [20, -20, 20, 20], width: 5 };
  const ys = (roads: Parameters<typeof buildRoadGeometry>[0]) => {
    const p = buildRoadGeometry(roads, ground, 0.15, deck).getAttribute("position");
    return Array.from({ length: p.count }, (_, i) => p.getY(i));
  };
  for (const y of ys([over])) expect(y).toBeCloseTo(8.15, 5);
  for (const y of ys([under])) expect(y).toBeCloseTo(2.15, 5);
});
