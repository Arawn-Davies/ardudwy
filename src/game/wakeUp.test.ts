import { expect, test } from "vitest";
import type { WalkGraph } from "../npc/pedestrians";
import { hospitalsOf } from "./wakeUp";

const graph = (pts: [number, number][]): WalkGraph =>
  ({ count: pts.length, find: () => undefined, neighbours: () => [], x: (k: number) => pts[k][0], z: (k: number) => pts[k][1], streets: [] }) as unknown as WalkGraph;
const area = (name: string, x: number, z: number) => ({ name, kind: "hospital", points: [x, z, x + 40, z, x + 40, z + 40, x, z + 40], size: 1600 });

test("you wake at the path nearest a hospital; a hospital with no path near isn't one to wake at (not inside its ward)", () => {
  const places = { places: [], areas: [area("Near", 0, 0), area("The Willows", 5000, 5000)] };
  const wakes = hospitalsOf(places, graph([[25, 60]]));
  expect(wakes).toEqual([{ name: "Near", x: 25, z: 60 }]);
});
