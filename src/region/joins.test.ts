import { expect, test } from "vitest";
import type { SaveState } from "../save";
import { joinedSave } from "./joins";

const joins = [{ region: "leicestershire", x: 131072, z: 8192 }];
const save = (more: Partial<SaveState>): SaveState => ({
  version: 1, region: "leicestershire", mode: "walk", camera: { x: 1, y: 80, z: 2 }, yaw: 0, pitch: 0, walker: { x: -1200, y: 60, z: 5400 },
  health: 90, wanted: 0, weapon: 1, cash: 50, ...more,
});

test("a game saved in a county now joined on goes on where you stood, at its place on the one map", () => {
  const s = joinedSave(save({ car: { x: -1210, z: 5390, heading: 1, speed: 3 }, boat: { mooring: 2, x: 0, z: 0, heading: 0 } }), "gogledd-cymru", joins);
  expect(s.region).toBe("gogledd-cymru");
  expect(s.walker).toEqual({ x: 129872, y: 60, z: 13592 });
  expect(s.camera).toEqual({ x: 131073, y: 80, z: 8194 });
  expect(s.car).toEqual({ x: 129862, z: 13582, heading: 1, speed: 3 });
  expect(s.boat).toBeUndefined(); // (its moorings aren't numbered as the map's)
  expect(s.cash).toBe(50);
});

test("your car left in a joined county is brought to its place, only if you've none by you", () => {
  const there = { x: 0, z: 0, heading: 0, speed: 0 };
  const own = { x: 5, z: 5, heading: 0, speed: 0 };
  const mine = joinedSave(save({ region: "gogledd-cymru", car: own, elsewhere: { leicestershire: there } }), "gogledd-cymru", joins);
  expect(mine.car).toEqual(own);
  expect(mine.elsewhere).toEqual({});
  expect(joinedSave(save({ region: "gogledd-cymru", elsewhere: { leicestershire: there } }), "gogledd-cymru", joins).car).toEqual({ ...there, x: 131072, z: 8192 });
});

test("a game saved on the map itself, or with nothing joined, is as it was", () => {
  const s = save({ region: "gogledd-cymru" });
  expect(joinedSave(s, "gogledd-cymru", joins)).toEqual(s);
  expect(joinedSave(save({}), "gogledd-cymru", [])).toEqual(save({}));
});
