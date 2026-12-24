import { expect, test } from "vitest";
import { batches, finish, type Job } from "./slices";
import { buildDriveGraph, driveGraphJob } from "../npc/traffic";
import { createTraffic } from "../npc/trafficSystem";
import { createWalkNetwork, rehomeJob, rehomeStranded } from "../npc/pedestrians";
import { routeBetween, routeJob } from "../npc/busroute";
import { createCoaches } from "../world/busService";
import { decksFromJson, decksJob } from "../world/bridges";
import { buildRoadIndex, roadIndexJob } from "../world/roadIndex";
import { placeStreetLights, streetLightsJob } from "../world/sky";
import { parseBuildings, parseBuildingsJob } from "../world/buildings";
import { createLoot } from "../game/loot";
import type { Road } from "../world/roads";

test("a list a batch at a time, in order, giving way after each; or all of it now", () => {
  const seen: number[][] = [];
  const job = batches([1, 2, 3, 4, 5], 2, (b) => seen.push(b));
  job.next();
  expect(seen).toEqual([[1, 2]]);
  finish(job);
  expect(seen).toEqual([[1, 2], [3, 4], [5]]);
  expect(finish((function* (): Job<string> { yield; return "done"; })())).toBe("done");
});

// a town's grid of streets, 40 by 40, with a path or two
const roads: Road[] = Array.from({ length: 1600 }, (_, k) => {
  const x = (k % 40) * 60, z = Math.floor(k / 40) * 60;
  return { id: `r${k}`, kind: k % 7 ? "residential" : "footway", width: 6, points: [x, z, x + 30, z + 1, x + 60, z, x + 60, z + 60] } as Road;
});
const count = (job: Job<unknown>) => {
  let n = 0;
  while (!job.next().done) n++;
  return n;
};

test("each whole-map job a new square of the map sets going gives way often, and comes to what it does done at once", () => {
  const deck = { road: Array.from({ length: 7 * 3000 }, (_, k) => (k % 7 === 6 ? 3 : k / 7)), rail: [0, 0, 9, 9, 1, 1, 2] };
  const houses = { buildings: Array.from({ length: 1500 }, (_, id) => ({ id, base: 0, top: 6, points: [id, 0, id + 5, 0, id + 5, 5] })) };
  for (const job of [driveGraphJob(roads), decksJob(deck), roadIndexJob(roads, 256), streetLightsJob(roads), parseBuildingsJob(houses)]) expect(count(job)).toBeGreaterThan(8);
  const g = finish(driveGraphJob(roads)), was = buildDriveGraph(roads);
  expect([g.count, g.neighbours(5), g.edge(0, 1)]).toEqual([was.count, was.neighbours(5), was.edge(0, 1)]);
  expect(finish(decksJob(deck))).toEqual(decksFromJson(deck));
  expect(finish(roadIndexJob(roads, 256))).toEqual(buildRoadIndex(roads, 256));
  expect(finish(streetLightsJob(roads))).toEqual(placeStreetLights(roads));
  expect(finish(parseBuildingsJob(houses))).toEqual(parseBuildings(houses));
});

test("the walkers' network changed a few roads at a time: whole at each pause, and in the end what it is done at once", () => {
  const a = createWalkNetwork(), b = createWalkNetwork();
  a.setRoads(roads.slice(0, 900));
  b.setRoads(roads.slice(0, 900));
  let pauses = 0;
  for (const job = a.setRoadsJob(roads.slice(500)); !job.next().done; pauses++)
    for (const n of [0, 50, a.graph.count - 1]) for (const m of a.graph.neighbours(n)) expect(a.graph.neighbours(m)).toContain(n);
  b.setRoads(roads.slice(500));
  expect(pauses).toBeGreaterThan(8);
  const ways = (n: typeof a) => Array.from({ length: n.graph.count }, (_, k) => [n.graph.x(k), n.graph.z(k), n.graph.neighbours(k).map((m) => n.graph.x(m) * 1e5 + n.graph.z(m)).sort()].join()).sort();
  expect(ways(a)).toEqual(ways(b));
  expect(a.graph.streets.length).toBe(b.graph.streets.length);
});

test("the traffic keeps to its old roads until the new ones are ready, then goes over to them", () => {
  const traffic = createTraffic(roads.slice(0, 800), () => 0);
  const was = traffic.driveGraph;
  const job = traffic.setRoadsJob(roads.slice(400));
  let pauses = 0;
  while (!job.next().done) {
    expect(traffic.driveGraph).toBe(was);
    pauses++;
  }
  expect(pauses).toBeGreaterThan(8);
  expect(traffic.driveGraph.count).toBe(buildDriveGraph(roads.slice(400)).count);
});

test("those whose path has gone are found another one at a time, the same as all at once", () => {
  const walk = () => {
    const n = createWalkNetwork();
    n.setRoads(roads.slice(0, 900));
    const peds = Array.from({ length: 120 }, (_, k) => ({ from: k * 3, to: n.graph.neighbours(k * 3)[0], t: 0.5, speed: 1, seed: k }));
    n.setRoads(roads.slice(500, 900));
    return { n, peds };
  };
  const a = walk(), b = walk();
  expect(count(rehomeJob(a.peds, a.n.graph, a.n.nearest))).toBeGreaterThan(20);
  rehomeStranded(b.peds, b.n.graph, b.n.nearest);
  expect(a.peds).toEqual(b.peds);
  for (const p of a.peds) expect(a.n.graph.neighbours(p.from)).toContain(p.to);
});

test("a way by road found a little at a time is the shortest, and a place no road held comes near is no way at all", () => {
  const g = buildDriveGraph(roads);
  const from = { x: 0, z: 0 }, to = { x: 2300, z: 2300 };
  expect(count(routeJob(g, from, to))).toBeGreaterThan(8);
  const way = routeBetween(g, from, to)!;
  const long = (p: { x: number; z: number }[]) => p.slice(1).reduce((n, q, k) => n + Math.hypot(q.x - p[k].x, q.z - p[k].z), 0);
  expect(way[0]).toEqual({ x: 60, z: 0 }); // (the corner itself is on a footpath)
  expect(long(way)).toBeLessThan(2300 * 2 + 200);
  // a stop in the next county, its roads not held: the whole network isn't searched for it
  expect(finish(routeJob(g, from, { x: 90000, z: 0 }, 600))).toBeUndefined();
  expect(count(routeJob(g, from, { x: 90000, z: 0 }, 600))).toBeLessThan(10);
});

test("a bus's way is worked out before it's on the road, and it doesn't go where no stop is near", () => {
  const added: unknown[] = [];
  const coaches = createCoaches(() => buildDriveGraph(roads), () => 0, (o) => added.push(o));
  const job = coaches.sendViaJob([{ x: 0, z: 0, name: "A" }, { x: 2300, z: 2300, name: "B" }], "1", true);
  job.next();
  expect(added.length).toBe(0);
  finish(job);
  expect(coaches.coaches[0].names).toEqual(["A", "B"]);
  finish(coaches.sendViaJob([{ x: 90000, z: 0, name: "C" }, { x: 95000, z: 0, name: "D" }], "2", true));
  expect(added.length).toBe(1);
});

test("what lies about is worked out a few roads at a time too", () => {
  const a = createLoot(() => 0), b = createLoot(() => 0);
  const houses = Array.from({ length: 400 }, (_, id) => ({ id, points: [id * 9, 0, id * 9 + 8, 0, id * 9 + 8, 8, id * 9, 8], door: [id * 9 + 4, 0] as [number, number] }));
  expect(count(a.holdJob(roads, houses, () => 0))).toBeGreaterThan(8);
  b.hold(roads, houses, () => 0);
  const keys = (l: typeof a) => [...l.pickups, ...l.cashDrops, ...l.weaponPickups].map((p) => (p as { key?: string }).key).sort();
  expect(keys(a)).toEqual(keys(b));
});
