import { expect, test } from "vitest";
import { roadSpots } from "./parking";

const road = (points: number[], kind = "primary") => ({ id: 1, kind, points, width: 6 });

test("near a road, the car is offered spots along it, nearest first, facing along the road", () => {
  // an east-west road; you stand 3 m north of it at x = 50
  const spots = roadSpots([road([0, 0, 100, 0])], 50, -3);
  expect(spots.length).toBeGreaterThan(3);
  // the first is on the road beside you
  expect(spots[0].x).toBeCloseTo(50, 0);
  expect(Math.abs(spots[0].z)).toBeLessThan(2);
  // all on the road, getting further away
  for (let i = 1; i < spots.length; i++) {
    expect(Math.abs(spots[i].z)).toBeLessThan(2);
    expect(Math.hypot(spots[i].x - 50, spots[i].z + 3)).toBeGreaterThanOrEqual(Math.hypot(spots[i - 1].x - 50, spots[i - 1].z + 3) - 1e-6);
  }
  // facing along the road (east or west), never across it
  for (const s of spots) expect(Math.abs(Math.sin(s.heading))).toBeCloseTo(1, 5);
});

test("footpaths, and roads too far away, offer nothing", () => {
  expect(roadSpots([road([0, 0, 100, 0], "footway")], 50, -3)).toEqual([]);
  expect(roadSpots([road([0, 0, 100, 0])], 50, -60)).toEqual([]);
});

test("spots stay on the road's length, not past its ends", () => {
  const spots = roadSpots([road([0, 0, 10, 0])], 1, 0);
  for (const s of spots) expect(s.x).toBeGreaterThanOrEqual(-1e-6);
  for (const s of spots) expect(s.x).toBeLessThanOrEqual(10 + 1e-6);
});

test("never right on top of you: standing in the road, the car pulls up a little way along it", () => {
  const spots = roadSpots([road([0, 0, 100, 0])], 50, 0);
  expect(spots.length).toBeGreaterThan(0);
  for (const s of spots) expect(Math.hypot(s.x - 50, s.z)).toBeGreaterThanOrEqual(3);
});

test("a stub of a road beside you isn't the only place looked: the road it joins has room", async () => {
  const { roadSpots } = await import("./parking");
  // a 1.5 m stub right by you, then a long road 10 m off
  const roads = [
    { kind: "service", points: [0, 0, 1.5, 0] },
    { kind: "residential", points: [-50, 10, 50, 10] },
  ];
  const spots = roadSpots(roads, 0.5, 0.5);
  expect(spots.length).toBeGreaterThan(0);
  expect(spots.some((s) => Math.abs(s.z - 10) < 0.01)).toBe(true);
});
