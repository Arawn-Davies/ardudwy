import { expect, test } from "vitest";
import { buildBarrierGeometry, parseBarriers } from "./barriers";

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
