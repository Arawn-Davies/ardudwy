import { expect, test } from "vitest";
import { parseStartView } from "./startView";

const origin = { e: 258100, n: 331250 };
const fallback = { x: -250, z: 250, y: 75, yaw: -Math.PI / 4, pitch: -0.05 };

test("no parameters gives the fallback view", () =>
  expect(parseStartView("", origin, fallback)).toEqual(fallback));

test("e and n place the camera by grid reference", () => {
  const v = parseStartView("?e=258480&n=331046", origin, fallback);
  expect([v.x, v.z]).toEqual([380, 204]);
  expect(v.y).toBe(75);
});

test("h sets the height and heading and pitch are in degrees", () => {
  const v = parseStartView("?e=258100&n=331250&h=140&heading=90&pitch=-30", origin, fallback);
  expect(v.y).toBe(140);
  expect(v.yaw).toBeCloseTo(-Math.PI / 2); // heading 90 looks east
  expect(v.pitch).toBeCloseTo(-Math.PI / 6);
});

test("heading 0 looks north and 180 south", () => {
  expect(parseStartView("?heading=0", origin, fallback).yaw).toBeCloseTo(0);
  expect(Math.abs(parseStartView("?heading=180", origin, fallback).yaw)).toBeCloseTo(Math.PI);
});

test("nonsense values are ignored one by one", () => {
  const v = parseStartView("?e=abc&n=331046&h=&pitch=999", origin, fallback);
  expect(v.x).toBe(fallback.x); // e was unusable
  expect(v.z).toBe(204);
  expect(v.y).toBe(75);
  expect(v.pitch).toBeCloseTo(Math.PI / 2 - 0.01); // clamped
});
