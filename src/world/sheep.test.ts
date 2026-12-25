import { expect, test } from "vitest";
import { createFlocks, placeSheep, sheepNear, stepSheep } from "./sheep";

const tiles = Array.from({ length: 16 }, (_, k) => ({ tx: k % 4, tz: Math.floor(k / 4) }));
const allField = () => "field";

test("sheep are put only in fields, and the same every time", () => {
  const a = placeSheep(tiles, 256, (x) => (x < 512 ? "field" : "grass"), () => false);
  expect(a.length).toBeGreaterThan(0);
  expect(a.every((s) => s.x < 512 + 14)).toBe(true);
  expect(placeSheep(tiles, 256, (x) => (x < 512 ? "field" : "grass"), () => false)).toEqual(a);
});

test("none on a road, in a building or in water", () => {
  const a = placeSheep(tiles, 256, allField, (x) => x > 300 && x < 700);
  expect(a.length).toBeGreaterThan(0);
  expect(a.some((s) => s.x > 300 && s.x < 700)).toBe(false);
});

test("they come in flocks, and graze within their flock however long they're left", () => {
  const a = placeSheep(tiles, 256, allField, () => false);
  for (let t = 0; t < 1200; t++) stepSheep(a, 0.5);
  for (const s of a) expect(Math.hypot(s.x - s.homeX, s.z - s.homeZ)).toBeLessThanOrEqual(14.01);
  const moved = a.filter((s) => s.walking || s.left > 0).length;
  expect(moved).toBe(a.length);
});

test("a wall stops a sheep: it grazes there instead of walking through", () => {
  const [s] = placeSheep(tiles, 256, allField, () => false);
  const x0 = s.x;
  for (let t = 0; t < 200; t++) stepSheep([s], 0.5, (x, z) => ({ x: Math.min(x, x0), z })); // nothing east of where it began
  expect(s.x).toBeLessThanOrEqual(x0 + 1e-9);
});

test("only the near ones, nearest first, at most so many", () => {
  const a = placeSheep(tiles, 256, allField, () => false);
  const near = sheepNear(a, 512, 512, 150, 20);
  expect(near.length).toBeLessThanOrEqual(20);
  for (let k = 1; k < near.length; k++) expect(Math.hypot(near[k].x - 512, near[k].z - 512)).toBeGreaterThanOrEqual(Math.hypot(near[k - 1].x - 512, near[k - 1].z - 512));
});

test("the flocks of the tiles round you, each placed once its land's known, and let go far behind", () => {
  let known = false;
  const asked = new Set<string>();
  const flocks = createFlocks((tx, tz) => tx >= 0 && tz >= 0, 256, (x, z) => {
    asked.add(`${Math.floor(x / 256)}_${Math.floor(z / 256)}`);
    return known || x < 512 ? "field" : undefined;
  }, () => false);
  const near = (x: number) => flocks.near(x, 512, 260, 1000);
  const same = (x: number) => sheepNear(placeSheep(tiles, 256, allField, () => false), x, 512, 260, 1000).map((s) => [s.x, s.z]);
  near(700);
  known = true;
  expect(near(700).map((s) => [s.x, s.z])).toEqual(same(700)); // (the same as the whole map's at once)
  expect([...asked].some((k) => k.startsWith("-"))).toBe(false);
  const [one] = near(700);
  one.heading = 9;
  expect(near(700)[0]).toBe(one); // (the same sheep, gone on where they are)
  near(50000);
  expect(flocks.all().some((s) => s.x < 5000)).toBe(false);
});
