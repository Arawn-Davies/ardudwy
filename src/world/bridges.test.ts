import { describe, expect, it, test } from "vitest";
import { bridgeGeometry, buildBridges, deckAt, deckFloor, decksFromJson, decksToJson } from "./bridges";

// an estuary: ground 6 m on the west bank (x <= 0) and 10 m on the east bank (x >= 100), 0 between
const ground = (x: number) => (x <= 0 ? 6 : x >= 100 ? 10 : 0);

test("a bridge's deck runs straight from the ground at one end to the ground at the other", () => {
  const b = buildBridges([{ points: [0, 0, 100, 0], width: 7 }], ground, 0);
  expect(deckAt(b, 0, 0)).toBeCloseTo(6, 5);
  expect(deckAt(b, 50, 0)).toBeCloseTo(8, 5);
  expect(deckAt(b, 100, 0)).toBeCloseTo(10, 5);
  // along a bend too, by distance along it
  const bent = buildBridges([{ points: [0, 0, 50, 0, 50, 50], width: 7 }], (x, z) => (z >= 50 ? 10 : x <= 0 ? 6 : 0), 0);
  expect(deckAt(bent, 50, 0)).toBeCloseTo(8, 5);
});

test("only on the deck: off its sides there's no deck", () => {
  const b = buildBridges([{ points: [0, 0, 100, 0], width: 7 }], ground, 0);
  expect(deckAt(b, 50, 3)).toBeDefined();
  expect(deckAt(b, 50, 4)).toBeUndefined();
  expect(deckAt(b, 150, 0)).toBeUndefined();
});

test("a deck never dips to the water: at least 3 m above the sea", () => {
  const low = buildBridges([{ points: [0, 0, 100, 0], width: 7 }], () => -1, 0);
  expect(deckAt(low, 50, 0)).toBeCloseTo(3, 5);
});

test("a bridge is drawn as a deck slab under the road with piers down to the ground", () => {
  const lines = [{ points: [0, 0, 100, 0], width: 7 }];
  const b = buildBridges(lines, ground, 0);
  const g = bridgeGeometry(b, ground);
  g.computeBoundingBox();
  const box = g.boundingBox!;
  // the slab spans the bridge, just under the deck (10 m at the east end)
  expect(box.min.x).toBeLessThanOrEqual(0.5);
  expect(box.max.x).toBeGreaterThanOrEqual(99.5);
  expect(box.max.y).toBeLessThanOrEqual(10);
  // piers reach down to the river bed (0 m)
  expect(box.min.y).toBeLessThanOrEqual(0.01);
});

test("a sloping deck's slab slopes with it: just under the deck at both ends, not flat at its middle's height", () => {
  // 5 m up at the west end to 11 m at the east: a flat slab stood 3 m over the road at one end and 3 m under it at the other
  const g = bridgeGeometry(buildBridges([{ points: [0, 0, 60, 0], width: 7 }], (x) => (x <= 0 ? 5 : x >= 60 ? 11 : 4), 0), () => 4);
  const p = g.getAttribute("position");
  const topNear = (x: number) => {
    let top = -Infinity;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i) - x) < 0.5) top = Math.max(top, p.getY(i));
    return top;
  };
  expect(topNear(0)).toBeCloseTo(5 - 0.05, 1);
  expect(topNear(60)).toBeCloseTo(11 - 0.05, 1);
});

test("a footbridge over the railway clears the trains, and comes down either side", async () => {
  const { buildBridges, deckAt } = await import("./bridges");
  // a 40 m footbridge, ground 10 m at both ends, over a railway running across its middle (rails at 10 m)
  const b = buildBridges([{ points: [0, -20, 0, 20], width: 2 }], () => 10, 0, { line: [-50, 0, 50, 0], height: () => 10 });
  expect(deckAt(b, 0, 0)).toBeGreaterThanOrEqual(14.8); // over the line
  expect(deckAt(b, 0, 2.5)).toBeGreaterThanOrEqual(14.8); // still over it
  expect(deckAt(b, 0, 19.5)!).toBeLessThan(deckAt(b, 0, 0)!); // lower towards the ends
  // not crossing the line: as before, ground to ground
  // (over another region's line, the same)
  const other = buildBridges([{ points: [0, -20, 0, 20], width: 2 }], () => 10, 0, { line: [-50, 900, 50, 900], more: [[-50, 0, 50, 0]], height: () => 10 });
  expect(other.segments).toEqual(b.segments);
  const flat = buildBridges([{ points: [0, 30, 0, 60], width: 2 }], () => 10, 0, { line: [-50, 0, 50, 0], height: () => 10 });
  expect(deckAt(flat, 0, 45)).toBeCloseTo(10, 5);
});

test("the steps up to a footbridge over the line climb to it, not a wall at its end", async () => {
  const { buildBridges, deckAt } = await import("./bridges");
  const over = { line: [-50, 0, 50, 0], height: () => 10 };
  // the span (z -4..4, over the line at z 0), and steps from the ground at z 14 up to its end at z 4
  const b = buildBridges([{ points: [0, -4, 0, 4], width: 2 }, { points: [0, 14, 0, 4], width: 2 }], () => 10, 0, over);
  const top = deckAt(b, 0, 4.5)!;
  expect(top).toBeGreaterThan(13); // the steps' top, at the span's end
  expect(deckAt(b, 0, 13.5)!).toBeLessThan(11); // their foot, on the ground
});

test("a platform is ground you stand on: its top, 0.9 m up, along its line and no further", async () => {
  const { buildBridges, deckAt } = await import("./bridges");
  const pl = buildBridges([{ points: [0, 0, 0, 30], width: 2.4 }], () => 5 + 0.9, -1000);
  expect(deckAt(pl, 0, 15)).toBeCloseTo(5.9, 5);
  expect(deckAt(pl, 1.1, 15)).toBeCloseTo(5.9, 5);
  expect(deckAt(pl, 2, 15)).toBeUndefined(); // off its edge, onto the line
});

test("a raised surface follows the ground under it, not a straight deck from end to end", async () => {
  const { buildSurface, deckAt } = await import("./bridges");
  const hill = (x: number, z: number) => (z < -50 ? 5 : 0) + x * 0; // a 5 m rise halfway along
  const s = buildSurface([{ points: [0, 0, 0, -100], width: 4 }], (x, z) => hill(x, z) + 0.9);
  expect(deckAt(s, 0, -20)).toBeCloseTo(0.9, 5);
  expect(deckAt(s, 0, -80)).toBeCloseTo(5.9, 5);
  expect(deckAt(s, 1.9, -80)).toBeCloseTo(5.9, 5); // across its width
  expect(deckAt(s, 2.5, -80)).toBeUndefined(); // off its side
});

describe("the decks you stand on, as one (deckFloor), and carried to the ports (decksToJson, decksFromJson)", () => {
  const flat = () => 0;
  // a footbridge 1.5 m wide at 4 m over a ditch, along z 0 from x 0 to 20; a road crossing under its middle
  const foot = buildBridges([{ points: [0, 0, 20, 0], width: 1.5 }], () => 4, -100);
  const level = buildBridges([{ points: [10, -10, 10, -2], width: 3 }], flat, -100);
  it("is the bridge's deck on it, all the way across its width, and nothing off it", () => {
    expect(deckFloor({ road: foot }, 5, 0)).toBeCloseTo(4, 5);
    expect(deckFloor({ road: foot }, 5, 0.7)).toBeCloseTo(4, 5); // (by its edge: still on it)
    expect(deckFloor({ road: foot }, 5, 1.2)).toBeUndefined();
  });
  it("leaves a way at ground level under a road bridge at the ground", () => {
    const over = buildBridges([{ points: [10, -10, 10, 10], width: 3 }], () => 4, -100);
    expect(deckFloor({ road: over, level }, 10, -5)).toBeUndefined();
    expect(deckFloor({ road: over, level }, 10, 5)).toBeCloseTo(4, 5);
  });
  it("carries whoever's up on a bridge over a way passing under it (a car on the deck doesn't fall through)", () => {
    // the same road bridge, 4 m up, over a lane at ground level: driving across it at deck height, the deck holds
    const over = buildBridges([{ points: [10, -10, 10, 10], width: 3 }], () => 4, -100);
    expect(deckFloor({ road: over, level }, 10, -5, 4)).toBeCloseTo(4, 5);
    expect(deckFloor({ road: over, level }, 10, -5, 3.2)).toBeCloseTo(4, 5); // (a step below it, coming up the ramp)
    // on the lane underneath, the deck is overhead: the ground
    expect(deckFloor({ road: over, level }, 10, -5, 0)).toBeUndefined();
  });
  it("comes back the same from its JSON (to the nearest centimetre)", () => {
    const back = decksFromJson(JSON.parse(JSON.stringify(decksToJson({ road: foot, level }))));
    for (const [x, z] of [[5, 0], [5, 0.7], [5, 1.2], [19.9, 0]]) expect(deckFloor(back, x, z)).toEqual(deckFloor({ road: foot, level }, x, z));
  });
});
