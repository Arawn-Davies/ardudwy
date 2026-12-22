import { expect, test } from "vitest";
import { buildWalkGraph, pedestrianPose, spawnPedestrians, stepPedestrians } from "./pedestrians";

const road = (id: string, kind: string, points: number[], width = 4) => ({ id, kind, width, points });

// A T junction: a street running east from (0,0) to (20,0), and a path north from its middle.
const street = road("1:0", "residential", [0, 0, 10, 0, 20, 0]);
const path = road("2:0", "footway", [10, 0, 10, -15], 1.5);

test("ways that share a point are joined there", () => {
  const g = buildWalkGraph([street, path]);
  expect(g.count).toBe(4); // (0,0) (10,0) (20,0) (10,-15)
  const middle = g.find(10, 0)!;
  expect(g.neighbours(middle).length).toBe(3);
  expect(g.neighbours(g.find(0, 0)!)).toEqual([middle]);
});

test("main roads are left out; people keep to streets and paths", () => {
  const g = buildWalkGraph([road("3:0", "primary", [0, 50, 100, 50]), street]);
  expect(g.count).toBe(3);
  expect(g.find(0, 50)).toBeUndefined();
});

test("a way with a repeated point does not make a zero-length step", () => {
  const g = buildWalkGraph([road("4:0", "path", [0, 0, 0, 0, 5, 0])]);
  expect(g.count).toBe(2);
  expect(g.neighbours(g.find(0, 0)!)).toEqual([g.find(5, 0)!]);
});

test("pedestrians are placed on the network, the same way for the same seed", () => {
  const g = buildWalkGraph([street, path]);
  const a = spawnPedestrians(g, 25, 7);
  const b = spawnPedestrians(g, 25, 7);
  const c = spawnPedestrians(g, 25, 8);
  expect(a).toHaveLength(25);
  expect(a).toEqual(b);
  expect(a).not.toEqual(c);
  for (const p of a) {
    expect(g.neighbours(p.from)).toContain(p.to);
    expect(p.t).toBeGreaterThanOrEqual(0);
    expect(p.t).toBeLessThan(1);
    expect(p.speed).toBeGreaterThan(0.8);
    expect(p.speed).toBeLessThan(1.9);
  }
});

test("an empty network has no pedestrians", () =>
  expect(spawnPedestrians(buildWalkGraph([]), 10, 1)).toEqual([]));

test("a pedestrian walks along their street at their own pace", () => {
  const g = buildWalkGraph([street]);
  const p = { from: g.find(0, 0)!, to: g.find(10, 0)!, t: 0, speed: 1.25, seed: 1 };
  stepPedestrians([p], g, 2);
  expect(p.t).toBeCloseTo(0.25); // 2.5 m of a 10 m stretch
  const pose = pedestrianPose(p, g);
  expect(pose.x).toBeCloseTo(2.5);
  expect(pose.heading).toBeCloseTo(-Math.PI / 2); // walking east
});

test("at a junction they carry on to another way rather than turning straight back", () => {
  const g = buildWalkGraph([street, path]);
  const start = g.find(0, 0)!;
  const middle = g.find(10, 0)!;
  for (let seed = 1; seed <= 20; seed++) {
    const p = { from: start, to: middle, t: 0.95, speed: 1.5, seed };
    stepPedestrians([p], g, 1); // 1.5 m: past the junction
    expect(p.from).toBe(middle);
    expect(p.to).not.toBe(start);
    expect(p.t).toBeGreaterThan(0);
  }
});

test("at a dead end they turn round", () => {
  const g = buildWalkGraph([street]);
  const p = { from: g.find(10, 0)!, to: g.find(20, 0)!, t: 0.9, speed: 1.5, seed: 3 };
  stepPedestrians([p], g, 1);
  expect([p.from, p.to]).toEqual([g.find(20, 0)!, g.find(10, 0)!]);
});

test("they walk on the pavement beside a street and near the middle of a path", () => {
  const g = buildWalkGraph([street, path]);
  const onStreet = pedestrianPose({ from: g.find(0, 0)!, to: g.find(10, 0)!, t: 0.5, speed: 1, seed: 1 }, g);
  expect(Math.abs(onStreet.z)).toBeCloseTo(2.8); // 4 m carriageway: 0.8 m beyond its edge
  const back = pedestrianPose({ from: g.find(10, 0)!, to: g.find(0, 0)!, t: 0.5, speed: 1, seed: 1 }, g);
  expect(back.z).toBeCloseTo(-onStreet.z); // the other side when walking the other way
  const onPath = pedestrianPose({ from: g.find(10, 0)!, to: g.find(10, -15)!, t: 0.5, speed: 1, seed: 1 }, g);
  expect(Math.abs(onPath.x - 10)).toBeLessThan(0.5);
});

test("a long step can cross several short stretches without getting lost", () => {
  const g = buildWalkGraph([road("5:0", "path", [0, 0, 1, 0, 2, 0, 3, 0, 4, 0])]);
  const p = { from: g.find(0, 0)!, to: g.find(1, 0)!, t: 0, speed: 1.5, seed: 9 };
  stepPedestrians([p], g, 2); // 3 m
  const pose = pedestrianPose(p, g);
  expect(pose.x).toBeCloseTo(3, 0);
  expect(Number.isFinite(p.t)).toBe(true);
  expect(g.neighbours(p.from)).toContain(p.to);
});

test("people start out in the streets, not scattered over hill paths", () => {
  const hillPath = road("9:0", "path", Array.from({ length: 400 }, (_, i) => (i % 2 === 0 ? 500 + i : 500)), 1);
  const g = buildWalkGraph([street, hillPath]);
  const peds = spawnPedestrians(g, 60, 11);
  expect(peds).toHaveLength(60);
  for (const p of peds) expect(g.x(p.from)).toBeLessThanOrEqual(20); // every one starts on the street
});

test("where there are only paths, people start on those", () => {
  const g = buildWalkGraph([road("9:0", "path", [0, 0, 50, 0, 100, 0], 1)]);
  expect(spawnPedestrians(g, 10, 3)).toHaveLength(10);
});

// --- being solid, and being knocked over ---
import { type Pedestrian, avoidPedestrians, knockDown } from "./pedestrians";

const lone = () => {
  const g = buildWalkGraph([road("7:0", "footway", [0, 0, 0, -40], 0.8)]);
  // standing 10 m up a path that runs north; a 0.8 m path keeps them on its centre line
  const p: Pedestrian = { from: g.find(0, 0)!, to: g.find(0, -40)!, t: 0.25, speed: 1.2, seed: 5 };
  return { g, p };
};

test("a walker cannot stand inside a pedestrian", () => {
  const { g, p } = lone();
  const out = avoidPedestrians(0.2, -10, 0.35, [p], g);
  expect(Math.hypot(out.x - 0, out.z + 10)).toBeCloseTo(0.35 + 0.3); // (the walker's radius and a pedestrian's, life-size)
  expect(out.x).toBeGreaterThan(0);
  expect(avoidPedestrians(5, -10, 0.35, [p], g)).toEqual({ x: 5, z: -10 });
});

test("a moving car knocks down the pedestrian it runs into", () => {
  const { g, p } = lone();
  const hit = knockDown([p], g, { x: 0, z: -8.2, heading: 0, speed: 10 });
  expect(hit).toBe(1);
  expect(p.down).toBeDefined();
  expect(pedestrianPose(p, g).fallen).toBe(1); // off their feet at once
  for (let i = 0; i < 30; i++) stepPedestrians([p], g, 0.1);
  expect(pedestrianPose(p, g).z).toBeLessThan(-10); // thrown on in the car's direction of travel
});

test("the car's whole length counts, not just its middle", () => {
  const { g, p } = lone();
  // car centre 1.9 m short of them: only the bonnet reaches
  expect(knockDown([p], g, { x: 0, z: -8.1, heading: 0, speed: 10 })).toBe(1);
  const again = lone();
  // 4 m short: a clear miss
  expect(knockDown([again.p], again.g, { x: 0, z: -6, heading: 0, speed: 10 })).toBe(0);
});

test("a car that is standing still, or passing wide, knocks no one down", () => {
  const { g, p } = lone();
  expect(knockDown([p], g, { x: 0, z: -8.5, heading: 0, speed: 0 })).toBe(0);
  expect(knockDown([p], g, { x: 3, z: -10, heading: 0, speed: 15 })).toBe(0);
  expect(p.down).toBeUndefined();
});

test("reversing into someone knocks them the way the car is travelling", () => {
  const { g, p } = lone();
  knockDown([p], g, { x: 0, z: -11.5, heading: 0, speed: -6 }); // facing north, moving south
  for (let i = 0; i < 30; i++) stepPedestrians([p], g, 0.1);
  expect(pedestrianPose(p, g).z).toBeGreaterThan(-10);
});

test("someone knocked down lies where they fell, then gets up and walks on", () => {
  const { g, p } = lone();
  knockDown([p], g, { x: 0, z: -8.2, heading: 0, speed: 10 });
  for (let i = 0; i < 40; i++) stepPedestrians([p], g, 0.1); // thrown and come to rest
  const fell = pedestrianPose(p, g);
  stepPedestrians([p], g, 1);
  const lying = pedestrianPose(p, g);
  expect([lying.x, lying.z]).toEqual([fell.x, fell.z]);
  expect(lying.fallen).toBe(1); // flat on the ground by now
  stepPedestrians([p], g, 10);
  expect(p.down).toBeUndefined();
  const up = pedestrianPose(p, g);
  expect(up.fallen).toBe(0);
  expect(up.x).toBeCloseTo(0); // back on their path
});

test("someone already down is not knocked again", () => {
  const { g, p } = lone();
  knockDown([p], g, { x: 0, z: -8.2, heading: 0, speed: 10 });
  const first = { ...p.down! };
  expect(knockDown([p], g, { x: first.x, z: first.z + 1, heading: 0, speed: 10 })).toBe(0);
  expect(p.down).toEqual(first);
});

test("a faster car throws them further", () => {
  const slow = lone();
  const fast = lone();
  knockDown([slow.p], slow.g, { x: 0, z: -8.2, heading: 0, speed: 4 });
  knockDown([fast.p], fast.g, { x: 0, z: -8.2, heading: 0, speed: 30 });
  for (let i = 0; i < 50; i++) {
    stepPedestrians([slow.p], slow.g, 0.1);
    stepPedestrians([fast.p], fast.g, 0.1);
  }
  expect(pedestrianPose(fast.p, fast.g).z).toBeLessThan(pedestrianPose(slow.p, slow.g).z);
});

test("a pedestrian who is down does not block a walker", () => {
  const { g, p } = lone();
  knockDown([p], g, { x: 0, z: -8.2, heading: 0, speed: 10 });
  const at = pedestrianPose(p, g);
  expect(avoidPedestrians(at.x, at.z, 0.35, [p], g)).toEqual({ x: at.x, z: at.z });
});

test("they never jump: turning a corner or round at a dead end, they walk across", () => {
  const g = buildWalkGraph([street, path]);
  const peds = spawnPedestrians(g, 30, 4);
  let last = peds.map((p) => pedestrianPose(p, g));
  for (let k = 0; k < 600; k++) {
    stepPedestrians(peds, g, 0.1);
    const now = peds.map((p) => pedestrianPose(p, g));
    now.forEach((q, i) => {
      expect(Math.hypot(q.x - last[i].x, q.z - last[i].z)).toBeLessThanOrEqual((peds[i].speed + 1.6) * 0.1 + 1e-6);
    });
    last = now;
  }
});

test("getting up, they walk back to their way rather than appearing on it", () => {
  const { g, p } = lone();
  stepPedestrians([p], g, 0.1);
  expect(knockDown([p], g, { x: 0, z: -8.3, heading: 0, speed: 30 })).toBe(1);
  for (let k = 0; k < 79; k++) stepPedestrians([p], g, 0.1); // thrown, landed, lying still
  const fell = pedestrianPose(p, g);
  for (let k = 0; k < 2; k++) stepPedestrians([p], g, 0.1); // up again after 8 s
  const first = pedestrianPose(p, g);
  expect(Math.hypot(first.x - fell.x, first.z - fell.z)).toBeLessThan(0.5);
});

test("someone thrown at a building lands outside it", () => {
  const { g, p } = lone();
  // a wall of a building just north of them
  const clear = (x: number, z: number) => (z < -11 ? { x, z: -11 } : { x, z });
  knockDown([p], g, { x: 0, z: -8.2, heading: 0, speed: 30 }, clear);
  expect(p.down!.z).toBeGreaterThanOrEqual(-11);
});

import { avoidInGrid, poseGrid } from "./pedestrians";

test("avoiding people through a grid of where everyone is gives the same answer as checking them all", () => {
  const g = buildWalkGraph([{ id: "1", kind: "residential", width: 5, points: [0, 0, 400, 0, 400, 400] }]);
  const peds = spawnPedestrians(g, 200, 9);
  stepPedestrians(peds, g, 3, () => 0, (x, z) => ({ x, z }));
  const grid = poseGrid(peds, g);
  for (const p of peds.slice(0, 40)) {
    const at = pedestrianPose(p, g);
    for (const [dx, dz] of [[0.2, 0], [0, 0.3], [2, 2]]) {
      const a = avoidPedestrians(at.x + dx, at.z + dz, 0.35, peds, g);
      const b = avoidInGrid(at.x + dx, at.z + dz, 0.35, grid);
      expect(b.x).toBeCloseTo(a.x, 6);
      expect(b.z).toBeCloseTo(a.z, 6);
    }
  }
});

test("hit by a car on high ground, a body still flies (it starts above the ground there, not under it)", () => {
  const peak = (height: number) => {
    const { g, p } = lone();
    knockDown([p], g, { x: 0, z: -8.2, heading: 0, speed: 14 });
    let top = -Infinity;
    for (let k = 0; k < 60; k++) {
      stepPedestrians([p], g, 1 / 60, () => height);
      top = Math.max(top, p.down!.rag!.y - height);
    }
    return top;
  };
  expect(peak(40)).toBeCloseTo(peak(0), 1);
  expect(peak(40)).toBeGreaterThan(1);
});

test("someone off the paths gets up where they landed, not back where they were hit", () => {
  const { g, p } = lone();
  p.free = { x: 0, z: -10, heading: 0 };
  knockDown([p], g, { x: 0, z: -8.2, heading: 0, speed: 14 });
  for (let k = 0; k < 60 * 30 && p.down; k++) stepPedestrians([p], g, 1 / 60);
  expect(p.down).toBeUndefined();
  expect(Math.hypot(p.free!.x - 0, p.free!.z + 10)).toBeGreaterThan(2);
});

test("a body thrown while paused is lifted onto the ground once, not again every paused frame", () => {
  const { g, p } = lone();
  knockDown([p], g, { x: 0, z: -8.2, heading: 0, speed: 14 });
  for (let k = 0; k < 5; k++) stepPedestrians([p], g, 0, () => 40);
  expect(p.down!.rag!.y).toBeLessThan(42);
});

test("the walk network made anew (a sector come or gone): everyone on it stays where they were", async () => {
  const { buildWalkGraph, spawnPedestrians, pedestrianPose, rehome } = await import("./pedestrians");
  const street = (id: string, x0: number) => ({ id, kind: "footway", width: 2, points: Array.from({ length: 21 }, (_, i) => [x0, -10 * i]).flat() });
  const g1 = buildWalkGraph([street("1:0", 0)]);
  const people = spawnPedestrians(g1, 12, 7);
  const before = people.map((p) => pedestrianPose(p, g1));
  const g2 = buildWalkGraph([street("2:0", 500), street("1:0", 0)]);
  rehome(people, g1, g2);
  people.forEach((p, i) => {
    const at = pedestrianPose(p, g2);
    expect(Math.hypot(at.x - before[i].x, at.z - before[i].z)).toBeLessThan(11);
  });
});

test("the nearest node by its grid: the same as looking at every node, for points near and far", async () => {
  const { buildWalkGraph, nearestNode, nearestNodeFinder } = await import("./pedestrians");
  const roads = Array.from({ length: 30 }, (_, k) => ({ id: `${k}:0`, kind: "footway", width: 2, points: [k * 37, 0, k * 37 + 20, 300 + k * 11, k * 37 + 60, 520] }));
  const g = buildWalkGraph(roads);
  const find = nearestNodeFinder(g);
  let s = 3;
  const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 300; i++) {
    const x = (r() - 0.3) * 3000, z = (r() - 0.3) * 2000;
    const a = nearestNode(g, x, z)!, b = find(x, z)!;
    expect(Math.hypot(g.x(b) - x, g.z(b) - z)).toBeCloseTo(Math.hypot(g.x(a) - x, g.z(a) - z), 9);
  }
});

test("the walk network made again with a cache asks no segment twice whether it runs through a building", async () => {
  const { buildWalkGraph } = await import("./pedestrians");
  const roads = Array.from({ length: 10 }, (_, k) => ({ id: `${k}:0`, kind: "footway", width: 2, points: [k * 50, 0, k * 50, 100, k * 50 + 30, 160] }));
  let asked = 0;
  const inside = (x: number) => (asked++, x > 210 && x < 215);
  const cache = new Map<string, boolean>();
  const a = buildWalkGraph(roads, inside, cache);
  const first = asked;
  const b = buildWalkGraph([...roads, { id: "99:0", kind: "footway", width: 2, points: [600, 0, 600, 50] }], inside, cache);
  expect(asked - first).toBeLessThan(first / 5); // (only the new road's segments asked)
  for (let n = 0; n < a.count; n++) expect(b.neighbours(b.find(a.x(n), a.z(n))!).length).toBe(a.neighbours(n).length);
});

test("a walk network grown and shrunk road by road is the network of what it holds, its points' numbers kept", async () => {
  const { buildWalkGraph, createWalkNetwork } = await import("./pedestrians");
  const road = (id: string, pts: number[], kind = "footway") => ({ id, kind, width: 2, points: pts });
  const a = road("1:0", [0, 0, 0, 50, 0, 100]);
  const b = road("2:0", [0, 50, 40, 50, 80, 60], "residential");
  const c = road("3:0", [0, 100, 30, 130]);
  const d = road("4:0", [500, 0, 500, 40]);
  const net = createWalkNetwork();
  net.setRoads([a, b, c]);
  const shape = (g: { count: number; x(n: number): number; z(n: number): number; neighbours(n: number): number[]; side(a: number, b: number): number }) => {
    const out: string[] = [];
    for (let n = 0; n < g.count; n++)
      for (const m of g.neighbours(n)) out.push(`${g.x(n)},${g.z(n)}>${g.x(m)},${g.z(m)}:${g.side(n, m)}`);
    return out.sort();
  };
  expect(shape(net.graph)).toEqual(shape(buildWalkGraph([a, b, c])));
  const kept = net.graph.find(0, 50);
  // a road gone, another come: the same as built from scratch, and the points still there keep their numbers
  net.setRoads([a, c, d]);
  expect(shape(net.graph)).toEqual(shape(buildWalkGraph([a, c, d])));
  expect(net.graph.find(0, 50)).toBe(kept);
  expect(net.graph.streets.every((n) => net.graph.neighbours(n).length > 0)).toBe(true);
});

test("a road's walls worked out beforehand (the bake's): the network built from them is the one that asks as it goes", async () => {
  const { buildWalkGraph, createWalkNetwork, walkWalls, wallKeys } = await import("./pedestrians");
  const roads = [
    { id: "1:0", kind: "footway", width: 2, points: [0, 0, 10, 0, 20, 0, 30, 0] },
    { id: "2:0", kind: "residential", width: 4, points: [0, 5, 30, 5] },
    { id: "3:0", kind: "path", width: 1, points: [12, -5, 12, 10] },
  ];
  const inside = (x: number, z: number) => x > 14 && x < 16 && z > -1 && z < 1; // (a wall across the footway)
  const ahead = new Map<string, boolean>();
  for (const r of roads) for (const [k, v] of wallKeys(r, walkWalls(r, inside))) ahead.set(k, v);
  let asked = 0;
  const net = createWalkNetwork(() => (asked++, false), ahead);
  net.setRoads(roads);
  expect(asked).toBe(0);
  const fresh = buildWalkGraph(roads, inside);
  for (let n = 0; n < fresh.count; n++) expect(net.graph.neighbours(net.graph.find(fresh.x(n), fresh.z(n))!).length).toBe(fresh.neighbours(n).length);
});

test("the network finds its nearest held point itself, kept up to date as roads come and go", async () => {
  const { createWalkNetwork, nearestNode } = await import("./pedestrians");
  const road = (id: string, x: number) => ({ id, kind: "footway", width: 2, points: [x, 0, x, 50, x + 20, 80] });
  const net = createWalkNetwork();
  net.setRoads([road("1:0", 0), road("2:0", 300)]);
  net.setRoads([road("2:0", 300), road("3:0", 900)]); // (the first gone: its points kept, but no way on from them)
  for (const [x, z] of [[1, 2], [310, 60], [880, -40], [-500, 10]]) {
    const n = net.nearest(x, z)!;
    expect(net.graph.neighbours(n).length).toBeGreaterThan(0);
    expect(n).toBe(nearestNode(net.graph, x, z));
  }
});

test("the network's nearest point from far off (kilometres from anything held) is still the nearest, found quickly", async () => {
  const { createWalkNetwork, nearestNode } = await import("./pedestrians");
  const road = (id: string, x: number, z: number) => ({ id, kind: "footway", width: 2, points: [x, z, x, z + 50, x + 20, z + 80] });
  const net = createWalkNetwork();
  net.setRoads([road("1:0", 0, 0), road("2:0", 30000, 20000), road("3:0", 2100, -900)]);
  net.setRoads([road("3:0", 2100, -900), road("4:0", 5000, 4000)]);
  const t = Date.now();
  for (const [x, z] of [[29000, 19000], [-8000, 3000], [15000, 15000], [2000, -1000]]) expect(net.nearest(x, z)).toBe(nearestNode(net.graph, x, z));
  for (let i = 0; i < 2000; i++) net.nearest(30000 - i, 20000);
  expect(Date.now() - t).toBeLessThan(300);
});

test("a road carrying its walls (the bake's): the walk network uses them, asking nothing and keeping nothing", async () => {
  const { buildWalkGraph, createWalkNetwork, walkWalls } = await import("./pedestrians");
  const roads = [
    { id: "1:0", kind: "footway", width: 2, points: [0, 0, 10, 0, 20, 0, 30, 0] },
    { id: "2:0", kind: "residential", width: 4, points: [0, 5, 30, 5] },
    { id: "3:0", kind: "path", width: 1, points: [12, -5, 12, 10] },
  ];
  const inside = (x: number, z: number) => x > 14 && x < 16 && z > -1 && z < 1;
  const carried = roads.map((r) => ({ ...r, walls: walkWalls(r, inside) }));
  let asked = 0;
  const cache = new Map<string, boolean>();
  const net = createWalkNetwork(() => (asked++, false), cache);
  net.setRoads(carried);
  expect(asked).toBe(0);
  expect(cache.size).toBe(0);
  const fresh = buildWalkGraph(roads, inside);
  for (let n = 0; n < fresh.count; n++) expect(net.graph.neighbours(net.graph.find(fresh.x(n), fresh.z(n))!).length).toBe(fresh.neighbours(n).length);
});

test("someone with no way yet (no paths where play started: the named character, stranded) stands, not a crash", () => {
  const graph = buildWalkGraph([]);
  const p: Pedestrian = { from: 0, to: 0, t: 0, speed: 1, seed: 1 };
  expect(() => stepPedestrians([p], graph, 0.1)).not.toThrow();
});
