import { expect, test } from "vitest";
import { ROAD_LIFT, type Road } from "./roads";
import { PAVEMENT, buildStreets, streetGround } from "./streets";

const street: Road = { id: "a", kind: "residential", width: 5, points: [0, 0, 60, 0] };
const house = (x: number, z: number) => ({ kind: "house", points: [x, z, x + 6, z, x + 6, z + 6, x, z + 6] });
const row = [5, 15, 25, 35, 45].flatMap((x) => [house(x, 8), house(x, -14)]);
const inside = (list: { points: number[] }[]) => (x: number, z: number) => list.some(({ points: p }) => x > p[0] && x < p[2] && z > p[1] && z < p[5]);
const flat = () => 0;
const laid = (roads: Road[], buildings = row, walls: { points: number[] }[] = []) => {
  const cells: [number, number][] = [];
  const g = buildStreets([{ road: roads[0], n: 0 }], streetGround(roads, buildings, inside(buildings), walls), flat, (x, z) => cells.push([x, z]));
  return { g, cells };
};

test("a street of houses has a pavement either side, a kerb above the road", () => {
  const { g, cells } = laid([street]);
  g.computeBoundingBox();
  expect(g.boundingBox!.max.z).toBeCloseTo(2.5 + PAVEMENT);
  expect(g.boundingBox!.min.z).toBeCloseTo(-2.5 - PAVEMENT);
  expect(g.boundingBox!.max.y).toBeGreaterThan(ROAD_LIFT + 0.05);
  for (const [, z] of cells) expect(Math.abs(z)).toBeGreaterThanOrEqual(2.5 - 1e-6); // none on the carriageway
});

test("a lane in open country has none", () => {
  expect(laid([street], []).g.getAttribute("position").count).toBe(0);
});

test("a pavement never runs over a road that joins, nor through a garden wall", () => {
  const side: Road = { id: "b", kind: "residential", width: 5, points: [30, 0, 30, 40] };
  const { cells } = laid([street, side], row, [{ points: [0, 3.9, 60, 3.9] }]);
  expect(cells.length).toBeGreaterThan(0);
  for (const [x, z] of cells) {
    if (z > 0) expect(Math.abs(x - 30)).toBeGreaterThan(2);
    expect(z).toBeLessThan(3.9);
  }
});

test("a main road through a town has a dashed line down its middle; a back street none", () => {
  const middle = (kind: string) => {
    const g = laid([{ ...street, kind, width: 6 }]).g, p = g.getAttribute("position");
    let n = 0;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i)) < 0.06) n++;
    return n;
  };
  expect(middle("secondary")).toBeGreaterThan(0);
  expect(middle("residential")).toBe(0);
});
