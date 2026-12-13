import { expect, test } from "vitest";
import { type Gate, canCross, cutGateway, gateHint, newGate, operateGate, roadsOutside, zoneTest } from "./reservoir";

// a square reservoir 40 m across, its middle at (0, 0); a public lane passing 8 m north of its edge
const water = [-20, -20, 20, -20, 20, 20, -20, 20];
const lane = { id: "lane", kind: "unclassified", width: 4.5, points: [-100, -28, 100, -28] };
const inZone = zoneTest(water, [lane], 6);
const GATE = { x: 0, z: -24 };

test("the private land is the water and a strip round it, stopping short of the public lane", () => {
  expect(inZone(0, 0)).toBe(true);
  expect(inZone(24, 0)).toBe(true); // the track round the edge
  expect(inZone(40, 0)).toBe(false);
  expect(inZone(0, -28)).toBe(false); // the lane itself stays public
  expect(inZone(0, -26.5)).toBe(false); // and its verge
});

test("the gate is locked to start with; E unlocks, opens, shuts and locks it in turn", () => {
  const g: Gate = newGate();
  expect(g).toMatchObject({ locked: true, open: false });
  expect(gateHint(g)).toMatch(/unlock/i);
  expect(operateGate(g)).toMatch(/unlock/i);
  expect(g).toMatchObject({ locked: false, open: false });
  expect(operateGate(g)).toMatch(/open/i);
  expect(g.open).toBe(true);
  expect(operateGate(g)).toMatch(/shut|close/i);
  expect(g.open).toBe(false);
  expect(gateHint(g)).toMatch(/lock the gate/i);
  expect(operateGate(g)).toMatch(/lock/i);
  expect(g).toMatchObject({ locked: true, open: false });
});

test("you can only cross the boundary through the open gate", () => {
  const shut = { locked: false, open: false };
  const open = { locked: false, open: true };
  const outside = { x: 0, z: -27 };
  const inside = { x: 0, z: -21 };
  expect(canCross(outside, inside, inZone, open, GATE)).toBe(true);
  expect(canCross(outside, inside, inZone, shut, GATE)).toBe(false);
  // over the fence away from the gate, open or not
  expect(canCross({ x: 30, z: -5 }, { x: 25, z: -5 }, inZone, open, GATE)).toBe(false);
  // getting out works the same way
  expect(canCross(inside, outside, inZone, open, GATE)).toBe(true);
  expect(canCross(inside, outside, inZone, shut, GATE)).toBe(false);
  // moving about on one side or the other is never stopped
  expect(canCross({ x: 0, z: 0 }, { x: 5, z: 5 }, inZone, shut, GATE)).toBe(true);
  expect(canCross({ x: 50, z: 0 }, { x: 55, z: 0 }, inZone, shut, GATE)).toBe(true);
});

test("roads and paths are cut where they run onto the private land, so no one walks or drives there", () => {
  const track = { id: "track", kind: "track", width: 2.5, points: [0, -28, 0, -22, 0, 0, 30, 0, 50, 0] };
  const out = roadsOutside([lane, track], inZone);
  for (const r of out) for (let i = 0; i < r.points.length; i += 2) expect(inZone(r.points[i], r.points[i + 1])).toBe(false);
  expect(out.some((r) => r.id.startsWith("track") && r.points.includes(50))).toBe(true); // the part beyond survives
  expect(out.find((r) => r.id === "lane")!.points).toEqual(lane.points);
});

test("a wall running through the gateway is cut there, leaving the gap the gate hangs in", () => {
  const wall = [0, 0, 10, 0, 20, 0];
  const parts = cutGateway(wall, { x: 10, z: 0.3 }, 2);
  expect(parts).toHaveLength(2);
  const ends = parts.map((p) => [p[0], p[p.length - 2]]);
  expect(ends[0][0]).toBe(0);
  expect(ends[0][1]).toBeCloseTo(8.02, 1); // stops short of the gateway
  expect(ends[1][0]).toBeCloseTo(11.98, 1);
  expect(ends[1][1]).toBe(20);
  // a wall elsewhere is left alone
  expect(cutGateway([0, 10, 20, 10], { x: 10, z: 0 }, 2)).toEqual([[0, 10, 20, 10]]);
});
