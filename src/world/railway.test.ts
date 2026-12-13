import { expect, test } from "vitest";
import { DWELL, LINE_SPEED, newTrain, parseRailway, stepTrain, trackAt } from "./railway";

// a straight line 3 km long, north to south, stations at 500 m and 2000 m
const rail = parseRailway({
  line: [0, 0, 0, 1000, 0, 3000],
  stations: [
    { name: "Gogledd", x: 5, z: 500 },
    { name: "De", x: -4, z: 2000 },
  ],
  platforms: [],
  crossings: [],
});

test("a point along the line, and the way it runs", () => {
  expect(rail.length).toBeCloseTo(3000);
  const p = trackAt(rail, 1500);
  expect(p.x).toBeCloseTo(0);
  expect(p.z).toBeCloseTo(1500);
  expect(Math.cos(p.heading)).toBeCloseTo(-1); // facing south (+z): heading ±π
});

test("stations sit at their distance along the line", () => {
  expect(rail.stations.map((s) => Math.round(s.along))).toEqual([500, 2000]);
});

test("a train gets up to line speed, then slows and stops at the next station's platform", () => {
  const t = newTrain(0, 1);
  let top = 0;
  let stoppedAt: number | undefined;
  for (let i = 0; i < 2000 && stoppedAt === undefined; i++) {
    const ev = stepTrain(t, rail, 0.1);
    top = Math.max(top, t.speed);
    if (ev?.arrived) stoppedAt = t.along;
  }
  expect(top).toBeLessThanOrEqual(LINE_SPEED + 1e-6);
  expect(top).toBeGreaterThan(LINE_SPEED * 0.6);
  expect(Math.abs(stoppedAt! - 500)).toBeLessThan(3);
  expect(t.speed).toBe(0);
});

test("it waits at the station, then goes on to the next", () => {
  const t = newTrain(0, 1);
  let arrivals: string[] = [];
  for (let i = 0; i < 6000; i++) {
    const ev = stepTrain(t, rail, 0.1);
    if (ev?.arrived) arrivals.push(ev.arrived);
    if (arrivals.length === 1 && ev?.departed) expect(t.waited).toBeGreaterThanOrEqual(DWELL - 0.11);
  }
  expect(arrivals.slice(0, 2)).toEqual(["Gogledd", "De"]);
});

test("at the end of the line it turns back", () => {
  const t = newTrain(2900, 1);
  let turned = false;
  for (let i = 0; i < 3000; i++) {
    stepTrain(t, rail, 0.1);
    if (t.dir === -1) turned = true;
    expect(t.along).toBeGreaterThanOrEqual(0);
    expect(t.along).toBeLessThanOrEqual(3000);
  }
  expect(turned).toBe(true);
});

import { trimRailway } from "./railway";

test("the line is trimmed to the stations in the world, and a little beyond the end ones", () => {
  const r = parseRailway({
    line: [0, 0, 1000, 0, 2000, 0, 3000, 0],
    stations: [
      { name: "Off the map", x: 100, z: 0 },
      { name: "A", x: 1200, z: 0 },
      { name: "B", x: 2500, z: 0 },
    ],
  });
  const t = trimRailway(r, (x) => x > 900, 200);
  expect(t.stations.map((s) => s.name)).toEqual(["A", "B"]);
  expect(t.points[0]).toBeCloseTo(1000, 3);
  expect(t.points[t.points.length - 2]).toBeCloseTo(2700, 3);
  expect(t.stations[0].along).toBeCloseTo(200, 3);
  expect(t.length).toBeCloseTo(1700, 3);
});
