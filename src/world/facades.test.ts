import type { Building } from "./buildings";
import * as THREE from "three";
import { describe, expect, it, test } from "vitest";
import { STEP_RISE, buildFacadeGeometries, doorSteps } from "./facades";

const RECT = [0, 0, 10, 0, 10, 6, 0, 6];
const house = { id: 1, base: 0, top: 8, points: RECT, kind: "house", door: [5, 6] as [number, number] };
const flat = () => 0;

/** Centres of each quad (4 vertices) of a geometry. */
const quads = (g: THREE.BufferGeometry) => {
  const p = g.getAttribute("position");
  const out: { x: number; y: number; z: number; w: number; h: number }[] = [];
  for (let i = 0; i < p.count; i += 4) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = i; k < i + 4; k++) {
      x0 = Math.min(x0, p.getX(k)); x1 = Math.max(x1, p.getX(k));
      y0 = Math.min(y0, p.getY(k)); y1 = Math.max(y1, p.getY(k));
      z0 = Math.min(z0, p.getZ(k)); z1 = Math.max(z1, p.getZ(k));
    }
    out.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2, w: Math.max(x1 - x0, z1 - z0), h: y1 - y0 });
  }
  return out;
};

test("a house has its front door where the door is, about 2 m tall", () => {
  const { doors } = buildFacadeGeometries([house], flat);
  const d = quads(doors);
  expect(d).toHaveLength(1);
  expect(d[0].x).toBeCloseTo(5);
  expect(d[0].z).toBeLessThan(6); // set back in the south wall
  expect(d[0].z).toBeGreaterThan(5.85);
  expect(d[0].h).toBeCloseTo(2.05);
  expect(d[0].y).toBeCloseTo(0.03 + 2.05 / 2); // on the floor level, a hair above the ground
});

test("windows sit on every wall, on each floor up to the eaves", () => {
  const { glass } = buildFacadeGeometries([house], flat);
  const w = quads(glass);
  const onWall = (pred: (q: (typeof w)[number]) => boolean) => w.filter(pred).length;
  expect(onWall((q) => q.z < 0.2)).toBeGreaterThan(0); // north
  expect(onWall((q) => q.z > 5.8)).toBeGreaterThan(0); // south
  expect(onWall((q) => q.x < 0.2)).toBeGreaterThan(0); // west
  expect(onWall((q) => q.x > 9.8)).toBeGreaterThan(0); // east
  const levels = new Set(w.map((q) => Math.round(q.y)));
  expect(levels.size).toBe(2); // eaves at 5.9 m: two storeys
  for (const q of w) expect(q.y + q.h / 2).toBeLessThan(8 - 0.35 * 6); // below the eaves
});

test("no window is put over the door", () => {
  const { glass } = buildFacadeGeometries([house], flat);
  for (const q of quads(glass)) {
    if (q.z > 5.8 && q.y < 2.5) expect(Math.abs(q.x - 5)).toBeGreaterThan(1.0);
  }
});

test("each window is set back in its wall, framed, with a sill standing out under it", () => {
  const { glass, frames } = buildFacadeGeometries([house], flat);
  const north = quads(glass).filter((q) => q.z < 0.2);
  expect(north.length).toBeGreaterThan(0);
  const f = quads(frames);
  for (const g of north) {
    expect(g.z).toBeGreaterThan(0.05); // (the wall's face is at 0, the house behind it)
    const round = f.filter((b) => Math.abs(b.x - g.x) < g.w / 2 + 0.2 && Math.abs(b.y - g.y) < g.h / 2 + 0.2 && b.z < 0.2);
    expect(round.some((b) => b.z < -0.03 && b.y < g.y - g.h / 2), "a sill, proud of the wall").toBe(true);
    expect(round.filter((b) => Math.abs(b.h - (g.h - 0.11)) < 0.01 && b.w < 0.07).length, "a jamb each side").toBeGreaterThanOrEqual(2);
  }
});

test("each pane says where it is in its window and which house it's in, for the room behind it", async () => {
  const { paneSeed } = await import("./glass");
  const { glass } = buildFacadeGeometries([house], flat);
  const pane = glass.getAttribute("pane"), p = glass.getAttribute("position");
  expect(pane.count).toBe(p.count);
  for (let i = 0; i < p.count; i++) {
    expect(pane.getZ(i)).toBeCloseTo(paneSeed(house.id), 5);
    const up = pane.getY(i) * 3;
    expect(up).toBeGreaterThan(0.4);
    expect(up).toBeLessThan(2.7); // above its own storey's floor
  }
});

test("a shop has plate glass either side of its door, and its fascia over them", () => {
  const shop = { ...house, id: 8, kind: "retail", points: [0, 0, 12, 0, 12, 8, 0, 8], door: [6, 8] as [number, number] };
  const { glass, frames } = buildFacadeGeometries([shop], flat);
  const front = quads(glass).filter((q) => q.z > 7.8 && q.y < 2.2);
  expect(front.some((q) => q.x < 5 && q.w > 1.8)).toBe(true);
  expect(front.some((q) => q.x > 7 && q.w > 1.8)).toBe(true);
  expect(quads(frames).some((q) => q.w > 11 && q.y > 2.3 && q.z > 8)).toBe(true);
});

test("windows and doors face outwards", () => {
  const { glass, doors } = buildFacadeGeometries([house], flat);
  for (const g of [glass, doors]) {
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    const idx = g.getIndex()!;
    for (let t = 0; t < idx.count; t += 3) {
      const a = idx.getX(t);
      expect((p.getX(a) - 5) * n.getX(a) + (p.getZ(a) - 3) * n.getZ(a)).toBeGreaterThan(0);
      const [b, c] = [idx.getX(t + 1), idx.getX(t + 2)];
      const u = [p.getX(b) - p.getX(a), p.getY(b) - p.getY(a), p.getZ(b) - p.getZ(a)];
      const v = [p.getX(c) - p.getX(a), p.getY(c) - p.getY(a), p.getZ(c) - p.getZ(a)];
      const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      expect(cross[0] * n.getX(a) + cross[1] * n.getY(a) + cross[2] * n.getZ(a)).toBeGreaterThan(0);
    }
  }
});

test("on a slope the ground-floor windows follow the ground", () => {
  const rising = (x: number) => x * 0.2; // 2 m higher at the east end
  const { glass } = buildFacadeGeometries([{ ...house, base: 0, top: 10 }], rising);
  for (const q of quads(glass)) {
    if (q.y < 3) expect(q.y - 0.9 - 0.6).toBeGreaterThan(rising(q.x) - 0.6); // sill above the ground beneath
  }
});

test("a building too short for a window gets none, and short walls get none", () => {
  const shed = { id: 2, base: 0, top: 1.5, points: RECT, kind: "shed" };
  expect(quads(buildFacadeGeometries([shed], flat).glass)).toHaveLength(0);
  const narrow = { id: 3, base: 0, top: 6, points: [0, 0, 1.2, 0, 1.2, 1.2, 0, 1.2] };
  expect(quads(buildFacadeGeometries([narrow], flat).glass)).toHaveLength(0);
});

describe("doorSteps: a flight up to a door above the street, each tread a solid block", () => {
  // the house's floor at 1.4 m (its back on a rise), the street outside the door at 0
  const slope = (_x: number, z: number) => (z < 3 ? 1.37 : 0);
  const steps = doorSteps(house, slope);
  it("climbs 1.4 m in risers no higher than a step (7 of 0.2 m), out from the door", () => {
    expect(steps.length).toBe(7);
    const tops = steps.map((s) => s.top);
    for (let k = 1; k < tops.length; k++) expect(tops[k - 1] - tops[k]).toBeCloseTo(0.2, 2); // (down, away from the door)
    expect(Math.max(...tops)).toBeCloseTo(1.4, 1);
    for (const s of steps) expect(Math.min(...s.points.filter((_, i) => i % 2 === 1))).toBeGreaterThanOrEqual(6 - 1e-6); // (outside the wall, z 6)
  });
  it("is none for a door at the street's own level", () => {
    expect(doorSteps(house, flat)).toEqual([]);
  });
  it("draws each tread closed: its top, front, both sides (the slab had a front and a top only)", () => {
    const g = buildFacadeGeometries([house], slope).steps;
    const p = g.getAttribute("position"), n = g.getAttribute("normal");
    let sides = 0;
    for (let k = 0; k < p.count; k++) if (Math.abs(n.getX(k)) > 0.9 && p.getZ(k) > 6 - 1e-6) sides++;
    expect(sides, "side faces on the steps").toBeGreaterThanOrEqual(7 * 2 * 4);
  });
});

describe("doorSteps on a slope: each step on the ground under it, none floating, the flight ending where it meets the ground", () => {
  it("steps down a street falling away from the door stand on it, each its own height", () => {
    const fall = (_x: number, z: number) => (z < 3 ? 1.37 : z < 6.2 ? 0 : -(z - 6.2) * 0.5);
    for (const st of doorSteps(house, fall)) {
      const zs = st.points.filter((_, i) => i % 2 === 1);
      const zMid = (Math.min(...zs) + Math.max(...zs)) / 2;
      expect(st.bottom, "down to the ground under it").toBeLessThanOrEqual(fall(5, zMid) + 1e-6);
    }
  });
  it("up a street rising from the door: fewer steps, none buried", () => {
    const rise = (_x: number, z: number) => (z < 3 ? 1.37 : z < 6.2 ? 0 : (z - 6.2) * 2);
    const steps = doorSteps(house, rise);
    expect(steps.length).toBeLessThan(7);
    for (const st of steps) {
      const zs = st.points.filter((_, i) => i % 2 === 1);
      expect(st.top).toBeGreaterThan(rise(5, Math.max(...zs)) - 0.05);
    }
  });
});

test("a flight of steps out through a front garden's wall: the wall has a gate there, as the house's path", async () => {
  const { doorWays } = await import("./facades");
  const { openAtRoads } = await import("./barriers");
  const slope = (_x: number, z: number) => (z < 3 ? 1.37 : 0);
  const ways = doorWays([house], slope);
  expect(ways.length).toBe(1);
  // the garden wall, 1.5 m out from the house's front (z 6), across the flight's line
  const wall = { id: "w", kind: "wall", points: [-5, 7.5, 15, 7.5] };
  const opened = openAtRoads([wall], ways);
  expect(opened.length, "the wall in two, a gate between").toBe(2);
  const gapAt = (x: number) => !opened.some((b) => Math.min(b.points[0], b.points[2]) <= x && Math.max(b.points[0], b.points[2]) >= x);
  expect(gapAt(5), "open across the flight (the door at x 5)").toBe(true);
  expect(doorWays([house], () => 0), "no flight, no path").toEqual([]);
});

test("down a street falling away from the door, the flight goes on down until its last step is one riser off the ground", () => {
  const fall = (_x: number, z: number) => (z < 3 ? 1.37 : z < 6.2 ? 0 : -(z - 6.2) * 0.5);
  const steps = doorSteps(house, fall);
  const last = steps[steps.length - 1];
  const zs = last.points.filter((_, i) => i % 2 === 1);
  const lowest = Math.min(fall(5, Math.min(...zs)), fall(5, Math.max(...zs)));
  expect(last.top - lowest, "the bottom step: a step up from the ground, not a wall").toBeLessThanOrEqual(STEP_RISE + 0.15);
});

test("a flight never runs out onto a road: it stops at the kerb, however far the street falls away", () => {
  // the street falling away as steeply as the flight descends: on its own the flight would run to its 20 steps
  const fall = (_x: number, z: number) => (z < 3 ? 2 : z < 6.2 ? 0 : -(z - 6.2) * 0.72);
  expect(doorSteps(house, fall).length).toBe(20);
  // a road whose kerb is 1.5 m out from the house's front (z 7.5 on)
  const onRoad = (_x: number, z: number) => z >= 7.5;
  const steps = doorSteps(house, fall, onRoad);
  expect(steps.length).toBeGreaterThan(0);
  for (const st of steps) {
    const zs = st.points.filter((_, i) => i % 2 === 1);
    expect(Math.max(...zs), "no step on the road").toBeLessThanOrEqual(7.5 + 1e-6);
  }
});

test("garden doors replace only ground floor windows and have their own steps", () => {
  const b = {...house,points:[0,0,10,0,10,10,0,10],door:[5,10] as [number,number], floor:0.6, top:12};
  const g = buildFacadeGeometries([b],flat);
  expect(quads(g.doors)).toHaveLength(2);
  const above = quads(g.glass).filter(w=>w.z<0.2 && Math.abs(w.x-5)<1);
  expect(above.length).toBeGreaterThan(0);
  expect(above.every(w=>w.y>3)).toBe(true);
  const steps = doorSteps(b,flat);
  expect(steps.some(s=>s.points[3]<0 || s.points[5]<0)).toBe(true);
  expect(steps.some(s=>s.points[3]>10 || s.points[5]>10)).toBe(true);
});

test("a building's doors, found without laying out its windows, are the ones its whole front has", async () => {
  const { doorsOf, facadeLayout } = await import("./facades");
  const slope = (x: number, z: number) => x * 0.1 + z * 0.05;
  const box = (w: number, d: number) => [0, 0, w, 0, w, d, 0, d];
  const list = [
    { id: 7, base: 0, top: 6, kind: "house", points: box(9, 7), door: [4, 0] },
    { id: 8, base: 0, top: 24, kind: "retail", points: box(60, 40), door: [30, 40] },
    { id: 9, base: 0, top: 6, kind: "terrace", points: box(5, 9), door: [2.5, 0], floor: 0.4 },
    { id: 10, base: 0, top: 6, kind: "yes", points: box(9, 7) }, // (none mapped)
    { id: 11, base: 0, top: 6, kind: "roof", points: box(9, 7), door: [4, 0] }, // (a canopy)
  ] as Building[];
  for (const b of list) {
    const { door, rear } = facadeLayout(b, slope);
    expect(doorsOf(b, slope)).toEqual({ door, rear });
  }
  expect(doorsOf(list[1], slope).door).toBeDefined();
});
