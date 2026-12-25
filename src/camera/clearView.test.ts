import { expect, test } from "vitest";
import { type Spans, buildObstacleIndex } from "../world/obstacles";
import { CAMERA_BODY, CLEAR_GAP, EASE_OUT, clearView, easeReach, holdClear, insideYou } from "./clearView";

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

/** How far (x, z) is from the nearest edge of a square wall; 0 inside it. */
const off = (p: { x: number; z: number }, [x0, z0, x1, , , z1]: number[]) => Math.hypot(Math.max(x0 - p.x, 0, p.x - x1), Math.max(z0 - p.z, 0, p.z - z1));

test("walking along a wall the camera stays right back, held off it: the picture's edge never cuts in", () => {
  const wall = square(0.4, -30, 8, 30); // (your right shoulder 0.4 m from it, the camera wanting to be 0.05 m from it)
  const c = holdClear({ x: 0, y: 1.6, z: 0 }, { x: 0.35, y: 2.2, z: 4.5 }, 1, { solids: solids([wall]) }, 1 / 60);
  expect(off(c, wall)).toBeGreaterThan(CAMERA_BODY - 0.01);
  expect(c.z).toBeGreaterThan(4);
  expect(c.close).toBe(true);
});

test("backed against a wall it comes forward, and slides along it as you turn", () => {
  const wall = square(-30, 1.5, 30, 6);
  let last: { x: number; z: number } | undefined;
  for (let a = -1.2; a <= 1.2; a += 0.02) {
    const c = holdClear(pivot, { x: Math.sin(a) * 4.5, y: 2.2, z: Math.cos(a) * 4.5 }, 1, { solids: solids([wall]) }, 1 / 60);
    expect(off(c, wall), `turned ${a.toFixed(2)}`).toBeGreaterThan(0.25);
    if (last) expect(Math.hypot(c.x - last.x, c.z - last.z), "no jumps").toBeLessThan(0.35);
    last = c;
  }
});

test("round a town's corners and alleys it's never in a building, or behind one", () => {
  const town = [square(1, -20, 9, -1), square(1, 0.6, 9, 20), square(-9, -20, -1, 20), square(-1, 6, 1, 8)];
  const s = solids(town);
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let checked = 0;
  for (let k = 0; k < 4000; k++) {
    const you = { x: -0.6 + rand() * 9, y: 1.6, z: -20 + rand() * 38 }, a = rand() * 7;
    if (town.some((w) => off(you, w) < 0.35)) continue;
    const c = holdClear(you, { x: you.x + Math.sin(a) * 4.5, y: 1.6 + rand() * 2, z: you.z + Math.cos(a) * 4.5 }, 1, { solids: s }, 1 / 60);
    checked++;
    for (const w of town) expect(off(c, w), JSON.stringify({ you, c })).toBeGreaterThan(0.12);
    expect(clearView(you, c, { solids: { ...s } }), "in sight of you").toBeGreaterThan(0.6);
  }
  expect(checked).toBeGreaterThan(300);
});

test("over a low wall, or nothing near: where it wants to be", () => {
  const low = square(-5, 4, 5, 4.5);
  const c = holdClear(pivot, { x: 0, y: 3, z: 8 }, 1, { solids: solids([low], [[low, { bottom: -Infinity, top: 1.2 }]]) }, 1 / 60);
  expect(c).toMatchObject({ x: 0, y: 3, z: 8, reach: 1, close: false });
});

test("a bus drawn up beside you holds the camera off too; the car you're in doesn't", () => {
  const bus = { x: 2, y: 0, z: 3, heading: 0, halfW: 1.25, halfL: 5.75, height: 3.2 };
  const c = holdClear(pivot, { x: 0.6, y: 2.2, z: 4.5 }, 1, { boxes: [bus] }, 1 / 60);
  expect(0.75 - c.x).toBeGreaterThan(CAMERA_BODY - 0.01);
  const mine = { x: 0, y: 0, z: 0, heading: 0, halfW: 1, halfL: 2.4, height: 1.75 };
  expect(holdClear({ x: 0, y: 1.2, z: 0 }, { x: 0, y: 2, z: 2.6 }, 1, { boxes: [mine] }, 1 / 60).z).toBeCloseTo(2.6);
});

test("your back to a wall, the camera's where you are: you're not drawn, till it's clear of you again", () => {
  // stood as near a wall as you can get (walker.ts WALKER_RADIUS), looking away from it
  const wall = square(-10, 0.25, 10, 5), you = { x: 0, y: 0, z: 0 };
  const c = holdClear(pivot, { x: 0.5, y: 2.2, z: 4 }, 1, { solids: solids([wall]) }, 1 / 60);
  expect(insideYou(c, you, false)).toBe(true);
  // out in the open, behind you or over your shoulder: you're drawn
  expect(insideYou({ x: 0.5, y: 2.2, z: 4 }, you, false)).toBe(false);
  expect(insideYou({ x: 0.5, y: 1.7, z: 1.1 }, you, false)).toBe(false);
  // over your head, or below your feet (up on a wall's top): not in you
  expect(insideYou({ x: 0, y: 2.6, z: 0 }, you, false)).toBe(false);
  expect(insideYou({ x: 0, y: -1, z: 0 }, you, false)).toBe(false);
});

test("at the edge of that you don't flicker: hidden, it takes a little more room to be drawn again", () => {
  const you = { x: 0, y: 0, z: 0 }, edge = { x: 0, y: 1.6, z: 0.62 };
  expect(insideYou(edge, you, false)).toBe(false);
  expect(insideYou(edge, you, true)).toBe(true);
  expect(insideYou({ ...edge, z: 0.8 }, you, true)).toBe(false);
});
