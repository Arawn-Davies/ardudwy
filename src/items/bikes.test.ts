import { expect, test } from "vitest";
import { placeBikes } from "./bikes";

const street = (id: string, points: number[], kind = "residential") => ({ id, kind, width: 5, points });

test("bicycles are left at the edge of ordinary streets, on the tarmac, facing along them", () => {
  const roads = [street("1", [0, 0, 1000, 0])];
  const bikes = placeBikes(roads, 10, 7);
  expect(bikes.length).toBeGreaterThan(3);
  for (const b of bikes) {
    expect(Math.abs(Math.abs(b.z) - 2.0)).toBeLessThan(0.01); // half a metre in from the edge of the 5 m street
    expect(Math.abs(Math.sin(b.heading))).toBeCloseTo(1, 5); // along the street (east or west)
  }
});

test("they're spread out, never two within 40 m", () => {
  const roads = [street("1", [0, 0, 2000, 0]), street("2", [0, 50, 2000, 50])];
  const bikes = placeBikes(roads, 40, 3);
  for (let i = 0; i < bikes.length; i++)
    for (let j = i + 1; j < bikes.length; j++) expect(Math.hypot(bikes[i].x - bikes[j].x, bikes[i].z - bikes[j].z)).toBeGreaterThanOrEqual(40);
});

test("not on main roads, tracks or footpaths, and the same every time", () => {
  const roads = [street("1", [0, 0, 1000, 0], "primary"), street("2", [0, 100, 1000, 100], "footway")];
  expect(placeBikes(roads, 10, 1)).toEqual([]);
  const quiet = [street("3", [0, 0, 1000, 0])];
  expect(placeBikes(quiet, 10, 5)).toEqual(placeBikes(quiet, 10, 5));
});
