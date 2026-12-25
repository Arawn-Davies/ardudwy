import { describe, it, expect, test } from "vitest";
import { BARBED_WIRE, buildBarbedWire, buildBarrierGeometry, parseBarriers, withBarbedWire } from "./barriers";

const wall = (points: number[]) => ({ id: "1:0", kind: "wall", points });

test("parseBarriers accepts the pipeline format", () =>
  expect(parseBarriers({ barriers: [wall([0, 0, 5, 0])] })).toEqual([wall([0, 0, 5, 0])]));
test("parseBarriers rejects a barrier of one point", () =>
  expect(() => parseBarriers({ barriers: [wall([0, 0])] })).toThrow(/barriers\[0\]\.points/));

test("a stone wall stands about a metre high and half a metre thick along its line", () => {
  const g = buildBarrierGeometry([wall([0, 0, 10, 0])], "wall", () => 5);
  g.computeBoundingBox();
  const b = g.boundingBox!;
  expect(b.max.y).toBeCloseTo(6.1);
  expect(b.min.y).toBeLessThan(5);
  expect(b.max.z - b.min.z).toBeCloseTo(0.5);
  expect([b.min.x, b.max.x]).toEqual([0, 10]);
});

test("it follows the ground along its length", () => {
  const g = buildBarrierGeometry([wall([0, 0, 10, 0])], "wall", (x) => x);
  const p = g.getAttribute("position");
  let topAtEnd = -Infinity;
  for (let i = 0; i < p.count; i++) if (p.getX(i) === 10) topAtEnd = Math.max(topAtEnd, p.getY(i));
  expect(topAtEnd).toBeCloseTo(11.1);
});

test("hedges are taller and thicker than walls, fences thin", () => {
  const box = (kind: string) => {
    const g = buildBarrierGeometry([{ id: "1:0", kind, points: [0, 0, 10, 0] }], kind, () => 0);
    g.computeBoundingBox();
    return g.boundingBox!;
  };
  expect(box("hedge").max.y).toBeGreaterThan(box("wall").max.y);
  expect(box("hedge").max.z - box("hedge").min.z).toBeGreaterThan(0.5);
  expect(box("fence").max.z - box("fence").min.z).toBeLessThan(0.15);
});

test("only barriers of the asked kind are built", () => {
  const g = buildBarrierGeometry([wall([0, 0, 10, 0]), { id: "2:0", kind: "hedge", points: [0, 5, 10, 5] }], "hedge", () => 0);
  g.computeBoundingBox();
  expect(g.boundingBox!.min.z).toBeGreaterThan(4);
});

test("faces point outwards and up", () => {
  const g = buildBarrierGeometry([wall([0, 0, 10, 0])], "wall", () => 0);
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const idx = g.getIndex()!;
  for (let t = 0; t < idx.count; t += 3) {
    const [a, b, c] = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
    const u = [p.getX(b) - p.getX(a), p.getY(b) - p.getY(a), p.getZ(b) - p.getZ(a)];
    const v = [p.getX(c) - p.getX(a), p.getY(c) - p.getY(a), p.getZ(c) - p.getZ(a)];
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    expect(cross[0] * n.getX(a) + cross[1] * n.getY(a) + cross[2] * n.getZ(a)).toBeGreaterThan(0);
  }
});

test("the long boundaries along the lane up to the reservoir become barbed-wire fences; nothing else does", () => {
  const id = [...BARBED_WIRE][0];
  const out = withBarbedWire([
    { id: `${id}:0`, kind: "wall", points: [0, 0, 10, 0] },
    { id: "123:0", kind: "wall", points: [0, 5, 10, 5] },
  ]);
  expect(out.map((b) => b.kind)).toEqual(["barbed", "wall"]);
});

test("a barbed-wire fence is posts every 2.5 m with three strands of wire between them, following the ground", () => {
  const ground = (x: number) => x * 0.1; // rising 1 m in 10
  const { posts, wire } = buildBarbedWire([{ id: "a", kind: "barbed", points: [0, 0, 10, 0] }], ground);
  // 5 posts (0, 2.5, 5, 7.5, 10), each a box of 24 vertices
  expect(posts.getAttribute("position").count).toBe(5 * 24);
  // 4 gaps, 3 strands, 2 ends per segment
  const w = wire.getAttribute("position");
  expect(w.count).toBe(4 * 3 * 2);
  // the top strand at the far end sits about 1.2 m above the ground there
  const ys: number[] = [];
  for (let i = 0; i < w.count; i++) if (Math.abs(w.getX(i) - 10) < 1e-6) ys.push(w.getY(i));
  expect(Math.max(...ys)).toBeCloseTo(1 + 1.2, 1);
});

test("each run is closed at both ends, so its end is solid from any side", () => {
  const g = buildBarrierGeometry([wall([0, 0, 10, 0, 10, 10])], "wall", () => 0);
  const n = g.getAttribute("normal");
  const p = g.getAttribute("position");
  const caps: number[][] = [];
  for (let i = 0; i < n.count; i++) if (Math.abs(n.getY(i)) < 1e-6) caps.push([n.getX(i), n.getZ(i), p.getX(i), p.getZ(i)]);
  // an end cap at the start (x = 0) facing back along the wall (-x)...
  expect(caps.some(([nx, nz, x]) => nx < -0.99 && Math.abs(nz) < 1e-6 && Math.abs(x) < 1e-6)).toBe(true);
  // ...and one at the far end (z = 10) facing on along it (+z)
  expect(caps.some(([nx, nz, , z]) => nz > 0.99 && Math.abs(nx) < 1e-6 && Math.abs(z - 10) < 1e-6)).toBe(true);
});

import { buildPostAndRail } from "./barriers";

test("an ordinary fence is posts and two rails you can see through, a little over a metre high", () => {
  const g = buildPostAndRail([{ id: "f", kind: "fence", points: [0, 0, 10, 0] }], () => 0);
  g.computeBoundingBox();
  const box = g.boundingBox!;
  expect(box.max.y).toBeGreaterThan(1.0);
  expect(box.max.y).toBeLessThan(1.25);
  expect(box.max.z - box.min.z).toBeLessThan(0.2); // thin
  // 5 posts and 2 rails per gap (4 gaps): boxes of 24 vertices each
  expect(g.getAttribute("position").count).toBe((5 + 4 * 2) * 24);
});

import { openAtRoads, roadOpener } from "./barriers";

const lane = { kind: "unclassified", width: 4, points: [0, -100, 0, 100] }; // runs north-south along x = 0

test("a fence across a road is cut where the road goes through, so it never blocks it", () => {
  const out = openAtRoads([{ id: "f", kind: "fence", points: [-30, 0, 30, 0] }], [lane]);
  expect(out).toHaveLength(2);
  const ends = out.map((b) => [b.points[0], b.points[b.points.length - 2]]).sort((a, b) => a[0] - b[0]);
  expect(ends[0][0]).toBe(-30);
  expect(ends[0][1]).toBeLessThanOrEqual(-2.6 + 0.6); // stops at the road's edge (and a little)
  expect(ends[1][0]).toBeGreaterThanOrEqual(2.6 - 0.6);
  expect(ends[1][1]).toBe(30);
  expect(out.every((b) => b.kind === "fence")).toBe(true);
});

test("a fence running alongside a road is left whole", () => {
  const along = [{ id: "a", kind: "barbed", points: [2.5, -50, 2.5, 50] }];
  expect(openAtRoads(along, [lane])).toEqual(along);
});


test("a wall running at a shallow angle across the carriageway is still cut where it's in the road", () => {
  const out = openAtRoads([{ id: "w", kind: "wall", points: [-3, -40, 3, 40] }], [lane]); // crosses x = 0 at about 4 degrees
  for (const b of out) for (let i = 0; i < b.points.length; i += 2) expect(Math.abs(b.points[i])).toBeGreaterThan(1.9);
});

test("no fence across a runway, and none on an apron", () => {
  const runway = { kind: "runway", width: 30, points: [0, -500, 0, 500] };
  const across = openAtRoads([{ id: "f", kind: "fence", points: [-100, 0, 100, 0] }], [runway]);
  for (const b of across) for (let i = 0; i < b.points.length; i += 2) expect(Math.abs(b.points[i])).toBeGreaterThan(15);
  const apron = [200, -50, 300, -50, 300, 50, 200, 50];
  const out = openAtRoads([{ id: "g", kind: "fence", points: [150, 0, 350, 0] }], [], [apron]);
  for (const b of out) for (let i = 0; i < b.points.length; i += 2) expect(b.points[i] <= 200 || b.points[i] >= 300).toBe(true); // up to its edge, never on it
});

import { addGates } from "./barriers";

test("footpaths open a gap too: no fence goes over any road or path", () => {
  const path = { kind: "footway", width: 2, points: [0, -100, 0, 100] };
  expect(openAtRoads([{ id: "f", kind: "fence", points: [-30, 0, 30, 0] }], [path])).toHaveLength(2);
});

const lengthOf = (p: number[]) => { let l = 0; for (let i = 0; i + 3 < p.length; i += 2) l += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); return l; };

test("a field closed all round gets a gate, so there's always a way in and out", () => {
  const field = [{ id: "field", kind: "fence", points: [0, 0, 100, 0, 100, 80, 0, 80, 0, 0] }];
  const out = addGates(field, []);
  expect(out.length).toBeGreaterThan(1); // broken somewhere
  const total = out.reduce((s, b) => s + lengthOf(b.points), 0);
  expect(360 - total).toBeGreaterThanOrEqual(3.9); // at least one 4 m gateway
});

test("the gate goes where the field meets a road, if one runs by", () => {
  const field = [{ id: "field", kind: "fence", points: [0, 0, 100, 0, 100, 80, 0, 80, 0, 0] }];
  const lane = { kind: "unclassified", width: 4, points: [-50, 90, 150, 90] }; // along the north side (z = 80 side)
  const out = addGates(field, [lane]);
  // the gap is on the side by the lane (z = 80)
  const ends = out.flatMap((b) => [[b.points[0], b.points[1]], [b.points[b.points.length - 2], b.points[b.points.length - 1]]]);
  expect(ends.some(([, z]) => Math.abs(z - 80) < 1e-6)).toBe(true);
});

test("short bits of wall are left as they are; long boundaries get two gates", () => {
  expect(addGates([{ id: "s", kind: "wall", points: [0, 0, 8, 0] }], [])).toHaveLength(1);
  const long = addGates([{ id: "l", kind: "fence", points: [0, 0, 400, 0] }], []);
  expect(long).toHaveLength(3);
});

describe("a small closed ring of wall (a plinth, a bin store) is one solid block, not four walls overlapping", () => {
  // the castle courtyard's: 0.6 m by 1.7 m, mapped as a closed wall
  const ring = [1.09, 16.51, 1.14, 14.84, 0.53, 14.83, 0.46, 16.48, 1.09, 16.51];
  const g = buildBarrierGeometry([{ id: "967131779", kind: "wall", points: ring }], "wall", () => 0);
  const pos = g.getAttribute("position"), nor = g.getAttribute("normal");
  it("is its outline raised: no vertex outside it, the top over it", () => {
    for (let k = 0; k < pos.count; k++) {
      expect(pos.getX(k)).toBeGreaterThanOrEqual(0.45);
      expect(pos.getX(k)).toBeLessThanOrEqual(1.15);
    }
    let up = 0;
    for (let k = 0; k < pos.count; k++) if (nor.getY(k) === 1) up++;
    expect(up, "a top").toBeGreaterThan(0);
  });
  it("is closed: four sides facing out, and a top", () => {
    const idx = g.getIndex()!;
    expect(idx.count / 3).toBe(4 * 2 + 2); // (four sides of two triangles, a top of two)
  });
});

test("the small ring's solid right through, as it's drawn (not four thin walls with a gap between)", async () => {
  const { worldSolids } = await import("./worldSolids");
  const { buildObstacleIndex, insideAny } = await import("./obstacles");
  const ring = [1.09, 16.51, 1.14, 14.84, 0.53, 14.83, 0.46, 16.48, 1.09, 16.51];
  const solids = worldSolids({ solid: [], roads: [], barriers: [{ kind: "wall", points: ring }], trees: [] }, 64);
  const index = buildObstacleIndex(solids, 32);
  expect(insideAny(0.8, 15.7, index), "its middle").toBe(true);
  expect(insideAny(0.8, 17.5, index), "beside it").toBe(false);
});

test("a wall nowhere near an airfield's apron isn't tried against it, half-metre by half-metre", () => {
  const apron = [50000, 0, 50100, 0, 50100, 100, 50000, 100];
  let reads = 0;
  const counted = new Proxy(apron, { get: (t, k, r) => (typeof k === "string" && /^\d+$/.test(k) && reads++, Reflect.get(t, k, r)) });
  const lane = { kind: "residential", width: 6, points: [0, -100, 0, 100] };
  const open = roadOpener([lane], [counted]);
  reads = 0;
  const out: ReturnType<typeof openAtRoads> = [];
  open({ id: "f", kind: "fence", points: [-30, 0, 30, 0] }, out);
  expect(out).toHaveLength(2); // (cut at the lane, as ever)
  expect(reads).toBe(0);
  open({ id: "g", kind: "fence", points: [49950, 50, 50150, 50] }, out);
  expect(out.slice(2).map((b) => b.points.map(Math.round))).toEqual([[49950, 50, 50000, 50], [50100, 50, 50150, 50]]);
});
