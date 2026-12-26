import { expect, it } from "vitest";
import { facadeLayout } from "./facades";
import { windowDamage } from "./impacts";
import { MAX_PANES } from "./glass";
import { streetDamage } from "./breakables";
import { buildObstacleIndex, insideAny } from "./obstacles";
import { postSolid } from "./solids";

const flat = () => 0;
const house = { id: 1, kind: "house", base: 0, top: 12, door: [6, 8] as [number, number], points: [0, 0, 12, 0, 12, 8, 0, 8] };
const row = facadeLayout(house, flat).windows.filter((w) => w.wall === 0 && w.y0 < 2);
const pane = row[1];
const hit = { x: pane.x, y: pane.y0 + 0.25, z: pane.z };
const buffer = new Float32Array(8 * MAX_PANES);

it("cracks once, then shatters without restoring glass", () => {
  const impact = windowDamage(buffer);
  expect(impact(hit, 1, [house], flat)).toBeUndefined();
  expect(impact(hit, 3, [house], flat)).toBe("crack");
  expect(impact(hit, 8, [house], flat)).toBe("shatter");
  expect(impact(hit, 3, [house], flat)).toBeUndefined();
  expect(buffer[3]).toBeLessThan(0);
  expect(buffer[11]).toBe(0);
});
it("distinguishes a shot through a pane from a shot into masonry", () => {
  const impact = windowDamage(buffer);
  expect(impact({ ...hit, y: 0 }, 0, [house], flat, true)).toBeUndefined();
  expect(impact(hit, 0, [house], flat, true)).toBe("shatter");
  expect(buffer[11]).toBe(0);
});
it("propagates high speed damage along the same row", () => {
  windowDamage(buffer)(hit, 20, [house], flat);
  expect(buffer[3]).toBeLessThan(0);
  expect(buffer[11]).toBeGreaterThan(0);
  for (let i = 8; buffer[i + 3]; i += 8) {
    expect(buffer[i + 1]).toBeCloseTo(buffer[1]);
    expect(buffer[i + 2]).toBeCloseTo(buffer[2]);
  }
});
it("drops the struck pole and removes only its base", () => {
  const street = streetDamage(() => {}, flat);
  const lamp = { x: 1, z: 0 };
  const index = buildObstacleIndex([postSolid(1, 0, 0.12), postSolid(1.3, 0, 0.12)], 16);
  street.setLamps([lamp]);
  street.update(0, 0, 0.01);
  street.strike(0, 0, 1, { speed: 3, y: 0, heading: 0 }, index);
  expect(insideAny(1, 0, index)).toBe(true);
  street.strike(0, 0, 1, { speed: 15, y: 0, heading: 0 }, index);
  expect(street.brokenLamp(lamp)).toBe(true);
  expect(insideAny(1, 0, index)).toBe(false);
  expect(insideAny(1.3, 0, index)).toBe(true);
});

it.each([true, false])("keeps furniture damage after streaming in lightweight mode %s", (lightweight) => {
  const street = streetDamage(() => {}, flat, lightweight);
  const bin = { id: "wheelie_bin", building: 7, x: 1, z: 0, yaw: 0 };
  const index = buildObstacleIndex([], 16);
  street.setProps([bin]);
  street.update(0, 0, 0.01, index);
  expect(insideAny(1, 0, index)).toBe(true);
  street.strike(0, 0, 1, { speed: 10, y: 5, heading: 0 }, index);
  expect(insideAny(1, 0, index)).toBe(true);
  street.strike(0, 0, 1, { speed: 10, y: 0, heading: 0 }, index);
  expect(insideAny(1, 0, index)).toBe(false);
  street.update(500, 500, 1, index);
  street.setProps([{ ...bin }]);
  street.update(0, 0, 1, index);
  expect(insideAny(1, 0, index)).toBe(false);
});

it("shatters only facing glass once and cracks panes further from the blast", () => {
  let count = 0;
  const impact = windowDamage(buffer, () => count++);
  const origin = { ...hit, x: hit.x + pane.nx * 2, z: hit.z + pane.nz * 2 };
  impact.blast(origin, [house], flat);
  const first = count;
  expect(first).toBeGreaterThan(0);
  expect(Array.from(buffer).some((v, i) => i % 8 === 3 && v > 0)).toBe(true);
  for (let i = 0; i < buffer.length && buffer[i + 3]; i += 8) expect(buffer[i + 2]).toBeCloseTo(pane.z);
  impact.blast(origin, [house], flat);
  expect(count).toBe(first);
});

it("limits explosions by height and removes destroyed furniture from collisions", () => {
  const street = streetDamage(() => {}, flat);
  const index = buildObstacleIndex([], 16);
  street.setProps([{ id: "bench", building: 1, x: 1, z: 0, yaw: 0 }]);
  street.update(0, 0, 0, index);
  street.blast(0, 20, 0);
  expect(insideAny(1, 0, index)).toBe(true);
  street.blast(0, 0, 0);
  expect(insideAny(1, 0, index)).toBe(false);
});

it("scales quake damage from tremors to cracked glass and distant wreckage", () => {
  const street = streetDamage(() => {}, flat);
  const index = buildObstacleIndex([], 16);
  street.setProps([1, 40].map(x => ({ id: "bench", building: 1, x, z: 0, yaw: 0 })));
  street.update(0, 0, 0, index);
  const impact = windowDamage(buffer);
  function quake(m: number) {
    street.quake(0, 0, m);
    impact.blast(hit, [house], flat, m);
  }
  quake(2);
  expect(buffer[3]).toBe(0);
  expect(insideAny(1, 0, index)).toBe(true);
  quake(5);
  expect(buffer[3]).toBeGreaterThan(0);
  expect(insideAny(1, 0, index)).toBe(false);
  expect(insideAny(40, 0, index)).toBe(true);
  quake(9);
  expect(buffer[3]).toBeLessThan(0);
  expect(insideAny(40, 0, index)).toBe(false);
});
