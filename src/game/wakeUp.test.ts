import { expect, test } from "vitest";
import type { WalkGraph } from "../npc/pedestrians";
import { hospitalsOf, wakeHospitals } from "./wakeUp";

const graph = (pts: [number, number][]): WalkGraph =>
  ({ count: pts.length, find: () => undefined, neighbours: () => [1], x: (k: number) => pts[k][0], z: (k: number) => pts[k][1], streets: [] }) as unknown as WalkGraph;
const area = (name: string, x: number, z: number) => ({ name, kind: "hospital", points: [x, z, x + 40, z, x + 40, z + 40, x, z + 40], size: 1600 });

test("you wake at the path nearest a hospital; a hospital with no path near isn't one to wake at (not inside its ward)", () => {
  const places = { places: [], areas: [area("Near", 0, 0), area("The Willows", 5000, 5000)] };
  const wakes = hospitalsOf(places, graph([[25, 60]]));
  expect(wakes).toEqual([{ name: "Near", x: 25, z: 60 }]);
});

test("a dropped sector's points (kept, with no way on from them) don't count as a path near a hospital", () => {
  const places = { places: [], areas: [area("Dropped", 0, 0)] };
  const g = { count: 1, find: () => undefined, neighbours: () => [], x: () => 25, z: () => 60, streets: [] } as unknown as WalkGraph;
  expect(hospitalsOf(places, g)).toEqual([]);
});

test("the hospitals to wake at are worked out again when the roads change (a sector held later has its hospital)", () => {
  const places = { places: [], areas: [area("Later", 1000, 1000)] };
  const pts: [number, number][] = [[0, 0]];
  const wakes = wakeHospitals(places, graph(pts));
  expect(wakes.list()).toEqual([]);
  pts.push([1025, 1060]);
  const later = wakeHospitals(places, graph(pts));
  expect(later.list()).toEqual([{ name: "Later", x: 1025, z: 1060 }]);
  const g = { ...graph(pts) } as WalkGraph;
  const held = wakeHospitals(places, g);
  held.list();
  (g as { count: number }).count = 1;
  expect(held.list(), "cached until the roads change").toHaveLength(1);
  held.reset();
  expect(held.list()).toEqual([]);
});
