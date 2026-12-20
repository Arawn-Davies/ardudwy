import { expect, test } from "vitest";
import { createTraffic } from "./trafficSystem";

test("each car in the traffic is drawn at the floor for its own height (on a bridge's deck over a lane, not in the lane)", () => {
  // a long straight road; the floor answers by height: up at 8 m (a deck) for those already up there, else 0
  const roads = [{ id: "1:0", kind: "primary", width: 6, points: Array.from({ length: 41 }, (_, i) => [0, -50 * i]).flat() }];
  const asked: (number | undefined)[] = [];
  const floor = (_x: number, _z: number, y?: number) => {
    asked.push(y);
    return y !== undefined && y > 4 ? 8 : 0;
  };
  const traffic = createTraffic(roads, floor);
  let seed = 3;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  let now = 0;
  const step = () => traffic.step({ me: { x: 0, z: -1000 }, camera: { x: 0, z: -1000 }, minutes: 12 * 60, scale: 1, inTheWay: [], dt: 0.1, now: (now += 0.5), lampsOn: false, random });
  for (let k = 0; k < 20; k++) step();
  expect(traffic.poses().length).toBeGreaterThan(0);
  const before = traffic.poses().length;
  asked.length = 0;
  step();
  // every car that was there asked at a height of its own (where it was drawn last); only one just come on, without
  const spawned = Math.max(0, traffic.poses().length - before);
  expect(asked.length).toBeGreaterThan(0);
  expect(asked.filter((y) => y === undefined).length).toBeLessThanOrEqual(spawned);
  expect(asked.filter((y) => y !== undefined).length).toBeGreaterThanOrEqual(Math.min(before, traffic.poses().length));
});
