import { expect, test } from "vitest";
import { publicLand } from "./publicLand";
import type { Road } from "./roads";
import type { Airfield } from "./world";

/** An airfield's line or apron that counts how often its points are read. */
function counted(points: number[], reads: { n: number }): number[] {
  return new Proxy(points, { get: (t, k, r) => (typeof k === "string" && /^\d+$/.test(k) && reads.n++, Reflect.get(t, k, r)) });
}

const field = (reads: { n: number }): Airfield => ({
  runways: [{ points: counted([0, 0, 1000, 0], reads), width: 40 }, { points: counted([90000, 40000, 91000, 41000], reads), width: 30 }],
  taxiways: [{ points: counted([0, 100, 500, 100, 500, 300], reads), width: 10 }],
  aprons: [counted([600, 100, 800, 100, 800, 200, 600, 200], reads)],
  hangars: [],
}) as unknown as Airfield;

const land = (airfield: Airfield, roads: Road[] = []) => publicLand({ roads, water: [], airfield });

test("on a runway, a taxiway or an apron, and within ten metres of a strip's side, is airside", () => {
  const { inAirside } = land(field({ n: 0 }));
  expect(inAirside(500, 29)).toBe(true); // 20 m of runway and 9 m
  expect(inAirside(500, 31)).toBe(false);
  expect(inAirside(-29, 0)).toBe(true); // off its end
  expect(inAirside(514, 200)).toBe(true); // the taxiway's second leg
  expect(inAirside(700, 150)).toBe(true); // the apron
  expect(inAirside(700, 201)).toBe(false); // (an apron has no margin)
  expect(inAirside(90500, 40500)).toBe(true); // the other airfield
  expect(inAirside(90500, 40600)).toBe(false);
});

test("between two airfields a long way apart, no runway's looked at", () => {
  const reads = { n: 0 };
  const { inAirside } = land(field(reads));
  reads.n = 0;
  for (let x = 2000; x < 89000; x += 1000) expect(inAirside(x, 20000)).toBe(false);
  expect(reads.n).toBe(0);
});

test("a road across a runway is two roads, one each side", () => {
  const road = { id: "r", kind: "residential", points: [500, -200, 500, -100, 500, 0, 500, 50, 500, 60] } as unknown as Road;
  expect(land(field({ n: 0 }), [road]).publicRoads.map((r) => r.points)).toEqual([[500, -200, 500, -100], [500, 50, 500, 60]]);
});
