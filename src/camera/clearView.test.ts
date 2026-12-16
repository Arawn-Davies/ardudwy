import { expect, test } from "vitest";
import { type Spans, buildObstacleIndex } from "../world/obstacles";
import { CLEAR_GAP, EASE_OUT, clearView, easeReach } from "./clearView";

const square = (x0: number, z0: number, x1: number, z1: number) => [x0, z0, x1, z0, x1, z1, x0, z1];
const solids = (fs: number[][], spans: [number[], { bottom: number; top: number }][] = []) => ({
  index: buildObstacleIndex(fs, 32),
  spans: new Map(spans) as Spans,
});
const at = (pivot: { x: number; y: number; z: number }, wanted: { x: number; y: number; z: number }, t: number) => ({
  x: pivot.x + (wanted.x - pivot.x) * t,
  y: pivot.y + (wanted.y - pivot.y) * t,
  z: pivot.z + (wanted.z - pivot.z) * t,
});

const pivot = { x: 0, y: 1.6, z: 0 };
const behind = { x: 0, y: 3, z: 8 }; // (the camera wants to be 8 m back)

test("a clear line: the camera goes all the way", () => {
  expect(clearView(pivot, behind, {})).toBe(1);
  expect(clearView(pivot, behind, { solids: solids([square(20, 20, 30, 30)]), ground: () => 0 })).toBe(1);
});

test("a wall behind you: the camera stops 0.3 m this side of it", () => {
  const wall = square(-5, 4, 5, 4.5); // (no span: solid all the way up)
  const r = clearView(pivot, behind, { solids: solids([wall]) });
  const c = at(pivot, behind, r);
  expect(c.z).toBeLessThan(4);
  expect(4 - c.z).toBeGreaterThan(CLEAR_GAP * 0.9);
  expect(4 - c.z).toBeLessThan(CLEAR_GAP * 1.6);
});

test("a low wall: seen over, the camera doesn't stop", () => {
  const wall = square(-5, 4, 5, 4.5);
  expect(clearView({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 3, z: 8 }, { solids: solids([wall], [[wall, { bottom: -Infinity, top: 1.2 }]]) })).toBe(1);
});

test("an arch: the line under its masonry passes, through it stops", () => {
  const arch = square(-3, 4, 3, 5);
  const s = { solids: solids([arch], [[arch, { bottom: 3.5, top: 8 }]]) };
  expect(clearView({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 2.2, z: 8 }, s)).toBe(1); // (under it)
  expect(clearView({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 7, z: 8 }, s)).toBeLessThan(1); // (up into it)
});

test("a ridge in the ground between you and the camera stops it", () => {
  const ground = (_x: number, z: number) => (z > 3 && z < 5 ? 4 : 0);
  const r = clearView(pivot, behind, { ground });
  expect(r).toBeLessThan(1);
  expect(at(pivot, behind, r).z).toBeLessThan(3.2);
});

test("a car parked behind you stops it", () => {
  const car = { x: 0, y: 0, z: 5, heading: 0, halfW: 1, halfL: 2.2, height: 1.5 };
  const r = clearView({ x: 0, y: 1.0, z: 0 }, { x: 0, y: 1.3, z: 10 }, { boxes: [car] });
  expect(at({ x: 0, y: 1.0, z: 0 }, { x: 0, y: 1.3, z: 10 }, r).z).toBeLessThan(2.8);
  expect(clearView({ x: 0, y: 1.0, z: 0 }, { x: 0, y: 3, z: 10 }, { boxes: [car] })).toBe(1); // (over its roof)
});

test("indoors: the camera stays inside the room's walls and under its ceiling", () => {
  const room = { points: square(-3, -3, 3, 3), ceiling: 2.6 };
  const r = clearView({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 2, z: 8 }, { room });
  expect(at({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 2, z: 8 }, r).z).toBeLessThan(3 - CLEAR_GAP * 0.9);
  const up = clearView({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 5, z: 1 }, { room });
  expect(at({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 5, z: 1 }, up).y).toBeLessThan(2.6);
});

test("riding: the camera stays inside the carriage", () => {
  const inside = { x: 10, y: 1, z: 0, heading: Math.PI / 2, halfW: 1.3, halfL: 11, height: 2.4 }; // (turned: its length along x)
  const from = { x: 10, y: 2.6, z: 0 };
  const r = clearView(from, { x: 10, y: 2.6, z: 4 }, { inside }); // (out through its side)
  expect(at(from, { x: 10, y: 2.6, z: 4 }, r).z).toBeLessThan(1.3);
  expect(clearView(from, { x: 16, y: 2.6, z: 0 }, { inside })).toBe(1); // (along it: room to spare)
});

test("a tree trunk or lamp post doesn't stop it", () => {
  const trunk = square(-0.2, 4, 0.2, 4.4);
  expect(clearView(pivot, behind, { solids: solids([trunk]) })).toBe(1);
});

test("easing: in at once, out over a while", () => {
  expect(easeReach(1, 0.3, 0.016)).toBe(0.3);
  const out = easeReach(0.3, 1, 0.1);
  expect(out).toBeCloseTo(0.3 + EASE_OUT * 0.1);
  expect(easeReach(0.95, 1, 1)).toBe(1);
});

test("a wall, fence or hedge (no span) is as high as a hedge over its ground: seen over above that, stops below", () => {
  const wall = square(-5, 4, 5, 4.5);
  const s = solids([wall]);
  const ground = () => 10;
  expect(clearView({ x: 0, y: 11.6, z: 0 }, { x: 0, y: 13, z: 8 }, { solids: s, ground })).toBe(1); // (over it: 12.3 m > 11.6 m)
  expect(clearView({ x: 0, y: 11, z: 0 }, { x: 0, y: 11.2, z: 8 }, { solids: s, ground })).toBeLessThan(1);
});
