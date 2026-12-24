import { expect, test } from "vitest";
import { joinedWorld, moveFootprints, moveSector, squaresOf } from "./joined";
import { SectorSet, sectorKey } from "./sectors";

const at = { x: 4096, z: 8192 };

test("a world joined on: its places, water and runways moved to where it stands, after the first's", () => {
  const j = joinedWorld("places", JSON.stringify({ places: [{ name: "A", x: 1, z: 2 }], streets: [], areas: [] }),
    [{ ...at, text: JSON.stringify({ places: [{ name: "B", x: 10, z: 20 }], streets: [{ name: "S", x: 0, z: 0 }], areas: [{ name: "P", points: [1, 2, 3, 4] }] }) }]);
  expect(JSON.parse(j)).toEqual({ places: [{ name: "A", x: 1, z: 2 }, { name: "B", x: 4106, z: 8212 }], streets: [{ name: "S", x: 4096, z: 8192 }], areas: [{ name: "P", points: [4097, 8194, 4099, 8196] }] });
  const w = JSON.parse(joinedWorld("water", '{"water":[]}', [{ ...at, text: '{"water":[{"id":5,"level":80,"points":[1,2]}]}' }]));
  expect(w.water).toEqual([{ id: 5, level: 80, points: [4097, 8194] }]);
  const a = JSON.parse(joinedWorld("airfield", '{"runways":[],"taxiways":[],"aprons":[],"hangars":[]}', [{ ...at, text: '{"runways":[{"points":[0,0,9,9],"width":30}],"taxiways":[],"aprons":[[1,1]],"hangars":[]}' }]));
  expect(a.runways).toEqual([{ points: [4096, 8192, 4105, 8201], width: 30 }]);
  expect(a.aprons).toEqual([[4097, 8193]]);
});

test("its sectors keep their squares, renumbered; a world with none there is as it was", () => {
  const base = '{"size":4096,"list":[[0,0]]}';
  expect(JSON.parse(joinedWorld("sectors", base, [{ ...at, text: '{"size":4096,"list":[[-1,3]]}' }])).list).toEqual([[0, 0], [0, 5]]);
  expect(joinedWorld("sectors", base, [])).toBe(base);
  expect(JSON.parse(joinedWorld("sectors", base, [{ ...at, text: "" }]))).toEqual(JSON.parse(base));
  expect(() => joinedWorld("sectors", base, [{ x: 100, z: 0, text: '{"size":4096,"list":[]}' }])).toThrow(/whole sectors/);
});

test("a sector's own things are moved with it: footprints, decks, roads, buildings and their doors", () => {
  const f = [new Float32Array([1, 2, 3, 4]) as unknown as number[]];
  moveFootprints(f, at);
  expect(Array.from(f[0])).toEqual([4097, 8194, 4099, 8196]);
  const s = {
    decks: { road: [0, 1, 2, 3, 50, 51, 3.25, 4, 5, 6, 7, 52, 53, 3] },
    roads: [{ id: "1:0", points: [1, 2, 3, 4], walls: [[5, 6]] }],
    buildings: [{ id: 7, base: 40, points: [1, 2], door: [3, 4] }],
  };
  moveSector(s, at);
  expect(s.decks.road).toEqual([4096, 8193, 4098, 8195, 50, 51, 3.25, 4100, 8197, 4102, 8199, 52, 53, 3]);
  expect(s.roads[0]).toEqual({ id: "1:0", points: [4097, 8194, 4099, 8196], walls: [[5, 6]] });
  expect(s.buildings[0]).toEqual({ id: 7, base: 40, points: [4097, 8194], door: [4099, 8196] });
});

test("a square two worlds both have ground in is held once for each, under its own name", () => {
  const list = JSON.parse(joinedWorld("sectors", '{"size":4096,"list":[[0,0],[1,0]]}', [
    { x: 0, z: 0, text: "" },
    { x: 0, z: 0, text: '{"size":4096,"list":[[1,0],[2,0]]}' },
    { x: 4096, z: 0, text: '{"size":4096,"list":[[0,0]]}' },
  ])).list;
  expect(list).toEqual([[0, 0], [1, 0], [1, 0, 2], [2, 0], [1, 0, 3]]);
  expect(list.map(sectorKey)).toEqual(["0_0", "1_0", "1_0_2", "2_0", "1_0_3"]);
  const set = new SectorSet(4096, list, 100);
  expect(set.update(6000, 2000).fetch.map(sectorKey)).toEqual(["1_0", "1_0_2", "1_0_3"]);
  expect(set.update(6000, 90000).drop.map(sectorKey)).toEqual(["1_0", "1_0_2", "1_0_3"]);
});

test("each world names its own ground: a neighbour's names there left out, and one both have given once", () => {
  const at0 = { x: 0, z: 0 };
  // the first has squares 0 and 1, the second 1 (shared) and 2
  const squares = squaresOf('{"size":100,"list":[[0,0],[1,0]]}', [{ ...at0, text: '{"size":100,"list":[[1,0],[2,0]]}' }])!;
  const place = (name: string, x: number) => ({ name, x, z: 50 });
  const j = JSON.parse(joinedWorld("places",
    JSON.stringify({ places: [place("West", 50), place("Border", 150), place("Theirs", 250), place("Far west", -900)], streets: [place("High Street", 120)], areas: [{ name: "Park", points: [180, 0, 210, 9] }] }),
    [{ ...at0, text: JSON.stringify({ places: [place("West", 51), place("Border", 152), place("Border", 1152), place("Theirs", 250), place("Far west", -900)], streets: [place("High Street", 121), place("High Street", 290)], areas: [{ name: "Park", points: [181, 0, 210, 9] }, { name: "Wood", points: [230, 0, 240, 9] }] }) }],
    squares));
  expect(j.places.map((p: { name: string; x: number }) => [p.name, p.x])).toEqual([["West", 50], ["Border", 150], ["Far west", -900], ["Border", 1152], ["Theirs", 250]]);
  expect(j.streets.map((p: { x: number }) => p.x)).toEqual([120, 290]);
  expect(j.areas.map((a: { name: string }) => a.name)).toEqual(["Park", "Wood"]);
});
