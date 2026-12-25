import { expect, test } from "vitest";
import type { Region } from "./api";
import { joinedPack, mapOf } from "./joinedPack";

const pack = (id: string, more: Partial<Region> = {}): Region => ({
  api: 1 as Region["api"], id, names: { en: id }, languages: ["en"], worldPath: `regions/${id}/`, seaLevel: 0, bridgeDatum: 0,
  start: { x: 0, z: 0, y: 10, yaw: 0, pitch: 0 }, ...more,
});
const east = { region: "east", x: 4096, z: 8192 };
const flight = (region: string) => ({ region, leave: { edge: "east" as const, at: 9 }, arrive: { out: 1, height: 1 }, scene: { en: "Flying" } });

test("the regions joined on bring what's theirs to where they stand, after the first's own", () => {
  const base = pack("base", {
    landmarks: [{ model: "maidOfHarlech", x: 1, z: 2 }],
    spots: [{ name: "Here", x: 5, z: 6 }],
    barbedWire: ["1"],
  });
  const joined = joinedPack(base, [east], {
    east: pack("east", {
      landmarks: [{ model: "clockTower", x: 10, z: 20, replaces: [7] }],
      spots: [{ name: "There", x: 0, z: 0 }],
      barbedWire: ["2"],
      pubs: [{ building: 3, name: "The Swan" }],
      gardens: [{ x: 1, z: 1, dx: 0, dz: 1, width: 5, depth: 9 }],
      infill: [{ id: -1, base: 0, top: 5, points: [0, 0, 1, 0, 1, 1], kind: "house" }],
      railProfile: [[1, 2, 73], [3, 4, 74]],
      railCuttings: [{ x: 1, z: 2, halfWidth: 3, halfLength: 4, height: 5 }],
      suspensionSpans: [{ from: [0, 1], to: [2, 3], approaches: [[4, 5, 28], [6, 7, 22]] }],
    }),
  });
  expect(joined.id).toBe("base");
  expect(joined.landmarks).toEqual([{ model: "maidOfHarlech", x: 1, z: 2 }, { model: "clockTower", x: 4106, z: 8212, replaces: [7] }]);
  expect(joined.spots).toEqual([{ name: "Here", x: 5, z: 6 }, { name: "There", x: 4096, z: 8192 }]);
  expect(joined.barbedWire).toEqual(["1", "2"]);
  expect(joined.pubs).toEqual([{ building: 3, name: "The Swan" }]);
  expect(joined.gardens).toEqual([{ x: 4097, z: 8193, dx: 0, dz: 1, width: 5, depth: 9 }]);
  // (each building added knows whose it is: what it's built of is that region's)
  expect(joined.infill).toEqual([{ id: -1, base: 0, top: 5, points: [4096, 8192, 4097, 8192, 4097, 8193], kind: "house", region: "east" }]);
  expect(joined.railProfile).toEqual([[4097, 8194, 73], [4099, 8196, 74]]);
  expect(joined.railCuttings).toEqual([{ x: 4097, z: 8194, halfWidth: 3, halfLength: 4, height: 5 }]);
  expect(joined.suspensionSpans).toEqual([{ from: [4096, 8193], to: [4098, 8195], approaches: [[4100, 8197, 28], [4102, 8199, 22]] }]);
});

test("no flight between regions that are one map; one that isn't joined on is still flown to", () => {
  const base = pack("base", { neighbours: [flight("east"), flight("north")] });
  expect(joinedPack(base, [east], { east: pack("east") }).neighbours?.map((n) => n.region)).toEqual(["north"]);
});

test("the packs themselves are left as they were", () => {
  const other = pack("east", { spots: [{ name: "There", x: 0, z: 0 }] });
  const base = pack("base", { spots: [{ name: "Here", x: 5, z: 6 }] });
  joinedPack(base, [east], { east: other });
  expect(other.spots).toEqual([{ name: "There", x: 0, z: 0 }]);
  expect(base.spots).toHaveLength(1);
});

test("a region that isn't in the build is left out", () => {
  const base = pack("base", { spots: [{ name: "Here", x: 5, z: 6 }] });
  expect(joinedPack(base, [east], {})).toEqual({ ...base, joins: [] });
});

test("which map a region is on: the one it's joined on to, and where it stands there; else its own", () => {
  const packs = { base: pack("base", { joins: [east] }), east: pack("east"), alone: pack("alone") };
  expect(mapOf("east", packs)).toEqual({ map: packs.base, at: { x: 4096, z: 8192 } });
  expect(mapOf("base", packs)).toEqual({ map: packs.base, at: { x: 0, z: 0 } });
  expect(mapOf("alone", packs)).toEqual({ map: packs.alone, at: { x: 0, z: 0 } });
});
