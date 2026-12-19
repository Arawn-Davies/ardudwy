import { expect, test } from "vitest";
import { roadRoom } from "./roadRoom";

const road = (kind: string, points: number[], width = 6) => ({ id: "1:0", kind, width, points });

test("the room in front of a door: metres to the nearest drivable road's edge, up to a reach", () => {
  const room = roadRoom([road("residential", [0, 0, 100, 0]), road("footway", [0, 5, 100, 5], 2)], 8);
  expect(room(50, 4).room).toBeCloseTo(1, 6); // 4 m from the middle of a 6 m road
  expect(room(50, 4).edge).toEqual({ x: 50, z: 3 }); // its edge's nearest point
  expect(room(50, -2).room).toBe(0); // on it
  expect(room(50, 30)).toEqual({ room: 8, edge: undefined }); // none in reach (a footway is no road)
  expect(room(-5, 3).room).toBeCloseTo(Math.hypot(5, 3) - 3, 6); // past its end
});

test("asked for every way, a footway, a path or a flight of public steps counts too", () => {
  const room = roadRoom([road("footway", [0, 0, 100, 0], 2), road("steps", [0, 20, 100, 20], 1.5)], 8, "every way");
  expect(room(50, 3).room).toBeCloseTo(2, 6);
  expect(room(50, 19.5).room).toBe(0);
});
