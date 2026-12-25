import { expect, test } from "vitest";
import * as THREE from "three";
import { parseRailway } from "./railway";
import { awayRailway, platformSlabs } from "./stations";

const file = {
  line: [0, 0, 0, 1000, 0, 60000],
  stations: [{ name: "Near", x: 0, z: 100 }, { name: "Far", x: 0, z: 50000 }],
  platforms: [[5, 60, 5, 140], [5, 49960, 5, 50040]],
  loops: [], sidings: [[8, 0, 8, 90]], branches: [[100, 0, 100, 500]], bridges: [[0, 10, 0, 20]],
};
const sign = (name: string) => Object.assign(new THREE.Object3D(), { name });

test("a platform is a slab as high as you step up, with a slope down at each end", () => {
  const g = platformSlabs([[5, 60, 5, 140]], [3], () => 20)!;
  g.computeBoundingBox();
  const b = g.boundingBox!;
  expect(b.min.y).toBeCloseTo(20, 5);
  expect(b.max.y).toBeCloseTo(20.9, 5);
  expect(b.max.x - b.min.x).toBeCloseTo(3, 1);
  expect(b.max.z - b.min.z).toBeGreaterThan(84);
  expect(platformSlabs([], [], () => 0)).toBeUndefined();
});

test("a joined region's stations are there as you near them, and gone when you've left", () => {
  const parent = new THREE.Group();
  const away = awayRailway(parent, file, { ground: () => 20, stand: () => 20.9, sign });
  expect(away.lines().lines).toHaveLength(0);
  expect(away.move(0, 0)).toBe(true);
  expect(away.lines().lines).toHaveLength(1);
  away.build();
  const names = () => { const out: string[] = []; parent.traverse((o) => out.push(o.name)); return out.filter((n) => n === "Near" || n === "Far" || n === "platforms"); };
  expect(names()).toEqual(["platforms", "Near"]);
  expect(away.solids()).toHaveLength(1); // (its shelter)
  expect(away.move(50, 50)).toBe(false); // (nothing come or gone)
  expect(away.move(0, 50000)).toBe(true);
  away.build();
  expect(names()).toEqual(["platforms", "Far"]);
  expect(away.move(90000, 0)).toBe(true);
  away.build();
  expect(names()).toEqual([]);
  expect(away.solids()).toHaveLength(0);
});

test("its tracks: the main line, its loops and its sidings as well as the branches", () => {
  const away = awayRailway(new THREE.Group(), file, { ground: () => 0, stand: () => 0, sign });
  expect(away.branches).toEqual([[100, 0, 100, 500], parseRailway(file).points, [8, 0, 8, 90]]);
});
