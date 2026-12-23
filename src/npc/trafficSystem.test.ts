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

test("given the roads again (a sector come or gone), the traffic keeps its cars where they were, on the new roads", () => {
  const line = (id: string, x0: number) => ({ id, kind: "primary", width: 6, points: Array.from({ length: 41 }, (_, i) => [x0, -50 * i]).flat() });
  const traffic = createTraffic([line("1:0", 0)], () => 0);
  let seed = 5;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  let now = 0;
  const step = () => traffic.step({ me: { x: 0, z: -1000 }, camera: { x: 0, z: -1000 }, minutes: 12 * 60, scale: 1, inTheWay: [], dt: 0.1, now: (now += 0.5), lampsOn: false, random });
  for (let k = 0; k < 30; k++) step();
  const before = traffic.poses().map((p) => ({ x: p.x, z: p.z }));
  expect(before.length).toBeGreaterThan(0);
  // the same road, and another far off: the graph's built anew
  traffic.setRoads([line("2:0", 5000), line("1:0", 0)]);
  const after = traffic.vehicles.map((v) => {
    const g = traffic.driveGraph;
    return { x: g.x(v.from), z: g.z(v.from) };
  });
  expect(after.length).toBe(before.length);
  after.forEach((p, i) => expect(Math.hypot(p.x - before[i].x, p.z - before[i].z)).toBeLessThan(51));
  step(); // (and it drives on)
});

test("the traffic's cars are life-size family cars, about 4.3 m long and 1.8 m wide, their wheels and lamps on them", async () => {
  const THREE = await import("three");
  const { trafficShapes } = await import("./trafficSystem");
  const { body, wheels, lamps } = trafficShapes();
  const box = (g: import("three").BufferGeometry) => (g.computeBoundingBox(), g.boundingBox!.clone());
  const b = box(body), w = box(wheels), l = box(lamps);
  const size = b.getSize(new THREE.Vector3());
  expect(size.z).toBeGreaterThan(4.2);
  expect(size.z).toBeLessThan(4.45);
  expect(size.x).toBeGreaterThan(1.72);
  expect(size.x).toBeLessThan(1.88);
  expect(w.min.y).toBeCloseTo(0, 2); // (the tyres on the road)
  expect(w.min.z).toBeGreaterThan(b.min.z + 0.5); // (the wheels under the body, not off its ends)
  expect(w.max.z).toBeLessThan(b.max.z - 0.5);
  expect(l.min.z).toBeLessThan(b.min.z + 0.03); // (the headlamps at the nose, not inside it)
  expect(l.min.z).toBeGreaterThan(b.min.z - 0.05);
});
