import { expect, test } from "vitest";
import { buildDriveGraph } from "./traffic";
import { nearestNode, routeBetween } from "./busroute";

const road = (id: string, points: number[]) => ({ id, kind: "primary", width: 6.5, points });

test("the nearest point on the road network to somewhere", () => {
  const g = buildDriveGraph([road("1", [0, 0, 100, 0, 200, 0])]);
  expect(g.x(nearestNode(g, 95, 20)!)).toBe(100);
});

test("a route follows the roads from one place to another, the shortest way", () => {
  // a square of roads with a long way round and a short cut
  const g = buildDriveGraph([
    road("a", [0, 0, 100, 0]),
    road("b", [100, 0, 100, 100]),
    road("c", [0, 0, 0, 300, 100, 300, 100, 100]),
  ]);
  const path = routeBetween(g, { x: 0, z: 0 }, { x: 100, z: 100 })!;
  expect(path[0]).toEqual({ x: 0, z: 0 });
  expect(path[path.length - 1]).toEqual({ x: 100, z: 100 });
  expect(path).toHaveLength(3); // via (100, 0), not round the long way
});

test("no route between roads that never meet", () => {
  const g = buildDriveGraph([road("a", [0, 0, 100, 0]), road("b", [500, 500, 600, 500])]);
  expect(routeBetween(g, { x: 0, z: 0 }, { x: 600, z: 500 })).toBeUndefined();
});
