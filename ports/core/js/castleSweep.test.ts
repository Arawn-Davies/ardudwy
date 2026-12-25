/**
 * The castle swept with the ports' own walking, against the baked world (ports/build/world: skipped where it
 * isn't baked): a walker stood on every one of the castle's tops, and on the ground all round and through it,
 * walking off each way. At no step may your body be inside masonry: a block drawn from its bottom to its top
 * that reaches above your knees (half a metre over your feet) and starts below your head. Never through a
 * wall, never dropped into one. (Judged here on its own, from what's drawn: not by the rule under test.)
 */
import { existsSync, readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { type Spans, buildObstacleIndex, eachNear } from "../../../src/world/obstacles";
import { deckFloor, decksFromJson } from "../../../src/world/bridges";
import { WALKER_RADIUS } from "../../../src/player/walker";
import { createPlayer, loadGame, setDecks, setSolids } from "../../../src/shared/port";

import { WORLD, bakedFloor } from "./bakedWorld";
import { encodeSolids } from "./solidsFile";
const baked = (existsSync(WORLD + "solids.bin") || existsSync(WORLD + "sectors.json")) && existsSync(WORLD + "floor.bin") && existsSync(WORLD + "pack.json");

/** How far from the world's origin (Harlech Castle) a castle cell is Harlech's. */
const HARLECH_REACH = 300;
/** The baked blocks: footprints, the buildings' and castle's spans, and the castle's 1 m cells. Of a world in sectors,
 * those of the four that meet at the castle (all of a county's are 35 million: more than a test holds). */
function bakedBlocks() {
  const near = ["-1_-1", "0_-1", "-1_0", "0_0"].map((s) => `${WORLD}sectors/${s}/solids.bin`).filter((f) => existsSync(f));
  const built: number[][] = [], fenced: number[][] = [], rest: number[][] = [];
  const tops: number[] = [], bottoms: number[] = [];
  for (const file of near.length ? near : [WORLD + "solids.bin"]) {
    const b = readFileSync(file);
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const n = v.getUint32(0, true);
    const all: number[][] = [];
    let at = 4;
    for (let k = 0; k < n; k++) {
      const len = v.getUint32(at, true);
      all.push(Array.from({ length: len }, (_, i) => v.getFloat32(at + 4 + i * 4, true)));
      at += 4 + len * 4;
    }
    const nBuilt = v.getUint32(at, true), nFenced = v.getUint32(at + 4, true);
    const under = new Array<number>(nBuilt).fill(-Infinity);
    let o = at + 8 + nBuilt * 4;
    const m = o + 4 <= b.byteLength ? v.getUint32(o, true) : 0;
    o += 4;
    for (let k = 0; k < m; k++, o += 8) under[v.getUint32(o, true)] = v.getFloat32(o + 4, true);
    for (let k = 0; k < nBuilt; k++) built.push(all[k]), tops.push(v.getFloat32(at + 8 + k * 4, true)), bottoms.push(under[k]);
    for (let k = nBuilt; k < n; k++) (k < nBuilt + nFenced ? fenced : rest).push(all[k]);
  }
  const footprints = [...built, ...fenced, ...rest];
  const buffer = encodeSolids(footprints, built.length, fenced.length, tops, bottoms);
  const spans: Spans = new Map(built.map((f, k) => [f, { bottom: bottoms[k], top: tops[k] }]));
  // (the castle's cells: the small squares, a metre at most; not a building whose outline happens to start up
  // its side, whose first edge has no width: Barmouth's, on the wider map)
  const side = (f: number[]) => f[2] - f[0];
  // (Harlech's: the world's other castles, from the map's outlines, are the generic kind, not its measured plan)
  const cells = built.flatMap((f, k) => (f.length === 8 && side(f) > 0.1 && side(f) <= 1 + 1e-3 && Math.abs(side(f) - (f[5] - f[3])) < 1e-3 && Math.hypot(f[0], f[1]) < HARLECH_REACH ? [{ x: f[0] + side(f) / 2, z: f[1] + side(f) / 2, top: tops[k] }] : []));
  // (the sweep's own lookup, in 2 m chunks: a step checks the few blocks round it, not a 32 m chunk's thousands)
  return { buffer, footprints, spans, cells, index: buildObstacleIndex(built, 32) };
}

// (each sweep looks the castle up in the whole baked world: a county's takes seconds)
describe.skipIf(!baked)("the castle, swept (the baked world)", { timeout: 60_000 }, () => {
  const still = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, run: false, jump: false };
  const places = { places: [{ name: "Harlech", kind: "town", x: 0, z: 0 }], areas: [] };
  const blocks = baked ? bakedBlocks() : undefined;
  // (the decks, exactly, as the native game reads them: the bridge to the gate is 1.5 m wide)
  if (baked && existsSync(WORLD + "decks.json")) setDecks(JSON.parse(readFileSync(WORLD + "decks.json", "utf8")));
  const floor = baked ? bakedFloor() : () => 0;
  // a save to put the walker anywhere, at any height (as loading a game does)
  const saves = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => saves.get(k) ?? null, setItem: (k: string, v: string) => saves.set(k, v), removeItem: (k: string) => saves.delete(k) };

  /** Whether your body (a hair narrower: touching a wall isn't in it) is in masonry that's in your way. */
  const inMasonry = (x: number, z: number, feet: number) => {
    const { index, spans } = blocks!;
    // (masonry you're in: drawn between your knees and your head)
    const solidHere = (f: number[]) => {
      const sp = spans.get(f);
      return !!sp && sp.top > feet + 0.5 + 0.02 && sp.bottom < feet + 1.8 - 0.02;
    };
    const r = WALKER_RADIUS * 0.9;
    const near: number[][] = [];
    eachNear(index, x - r, z - r, x + r, z + r, new Set(), (f) => near.push(f));
    for (const f of near) {
      if (!solidHere(f)) continue; // (the castle and the buildings; the walls and fences are flat footprints)
      let inside = false;
      for (let i = 0, j = f.length - 2; i < f.length; j = i, i += 2) {
        if (f[i + 1] > z !== f[j + 1] > z && x < ((f[j] - f[i]) * (z - f[i + 1])) / (f[j + 1] - f[i + 1]) + f[i]) inside = !inside;
      }
      let near = inside;
      for (let i = 0, j = f.length - 2; !near && i < f.length; j = i, i += 2) {
        const ex = f[i] - f[j], ez = f[i + 1] - f[j + 1];
        const t = Math.max(0, Math.min(1, ((x - f[j]) * ex + (z - f[j + 1]) * ez) / (ex * ex + ez * ez || 1)));
        near = Math.hypot(x - f[j] - ex * t, z - f[j + 1] - ez * t) < r;
      }
      if (near) return true;
    }
    return false;
  };

  let started = 0; // (walks that began where they were put: the sweep isn't sweeping nothing)
  // one walker, put each place by a save (as loading a game does): a new one for each of thousands of walks
  // ran the worker out of memory
  let walker: ReturnType<typeof createPlayer> | undefined;
  const player = () => (walker ??= createPlayer(0, 0, floor, places));
  /** Stand a walker at (x, y, z) (as a save puts you), walk it each way, and list every step in masonry. */
  const sweepFrom = (x: number, y: number, z: number) => {
    const out: string[] = [];
    for (const [mx, my] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const p = player();
      saves.set("ardudwy.save", JSON.stringify({ version: 1, mode: "walk", camera: { x, y: y + 3, z: z + 5 }, walker: { x, y, z }, yaw: 0, pitch: 0, health: 100, wanted: 0, weapon: 0 }));
      loadGame();
      let v = p.step(still, 1 / 60);
      for (let k = 0; k < 20; k++) v = p.step(still, 1 / 60);
      if (Math.abs(v.y - y) < 0.05) started++;
      for (let k = 0; k < 90; k++) {
        v = p.step({ ...still, moveX: mx, moveY: my, jump: k === 40 }, 1 / 60);
        if (inMasonry(v.x, v.z, v.y)) {
          out.push(`from ${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)} going ${mx},${my}: in masonry at ${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`);
          break;
        }
      }
    }
    return out;
  };

  it("on every one of its tops: never through a wall, never dropped into one", () => {
    setSolids(blocks!.buffer, 32);
    started = 0;
    const bad = blocks!.cells.flatMap((c) => sweepFrom(c.x, c.top, c.z));
    expect(blocks!.cells.length, "the castle's cells").toBeGreaterThan(4000);
    expect(started, "walks begun stood on the tops").toBeGreaterThan(blocks!.cells.length * 4 * 0.9);
    expect(bad.slice(0, 10), `${bad.length} of ${blocks!.cells.length * 4} walks went into masonry`).toEqual([]);
  }, 600_000);

  it("on the ground all round it and through its passages: never through a wall", () => {
    setSolids(blocks!.buffer, 32);
    const bad: string[] = [];
    for (let x = -45; x <= 45; x += 3) for (let z = -45; z <= 50; z += 3) if (!inMasonry(x, z, floor(x, z))) bad.push(...sweepFrom(x, floor(x, z), z));
    expect(bad.slice(0, 10), `${bad.length} walks went into masonry`).toEqual([]);
  }, 600_000);

  /** Walk from (x, z) on the ground along the legs: each a direction, walked until `done` (or `seconds`). */
  type Leg = { mx: number; my: number; done?: (v: { x: number; y: number; z: number }) => boolean; seconds?: number };
  const walkRoute = (x: number, z: number, legs: Leg[]) => {
    const p = player();
    saves.set("ardudwy.save", JSON.stringify({ version: 1, mode: "walk", camera: { x, y: floor(x, z) + 3, z: z + 5 }, walker: { x, y: floor(x, z), z }, yaw: 0, pitch: 0, health: 100, wanted: 0, weapon: 0 }));
    loadGame();
    let v = p.step(still, 1 / 60);
    const trail: string[] = [];
    for (const leg of legs) {
      for (let k = 0; k < (leg.seconds ?? 20) * 60 && !leg.done?.(v); k++) {
        v = p.step({ ...still, moveX: leg.mx, moveY: leg.my }, 1 / 60);
        if (inMasonry(v.x, v.z, v.y)) trail.push(`in masonry at ${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`);
      }
    }
    return { v, trail };
  };

  it("through the gate passage, from the ward to the outer portal and out", () => {
    setSolids(blocks!.buffer, 32);
    const { v, trail } = walkRoute(0, 4.5, [{ mx: 1, my: 0, done: (p) => p.x > 30, seconds: 16 }]); // east, along z 4.5
    expect(trail.slice(0, 3), `${trail.length} steps in masonry`).toEqual([]);
    expect(v.x, "out past the outer portal").toBeGreaterThan(27);
  });

  it("over the bridge to the gate, on its deck all the way (not sunk into it)", () => {
    setSolids(blocks!.buffer, 32);
    // from the gate passage's outer end, east along the footbridge (OSM way 117407486) to its far end
    const { v, trail } = walkRoute(29, 4.6, [{ mx: 1, my: 0, done: (p) => p.x > 41, seconds: 8 }]);
    expect(trail.slice(0, 3), `${trail.length} steps in masonry`).toEqual([]);
    expect(v.x, "across").toBeGreaterThan(40);
    // (every step of the way on the deck, at its height: the floor grid alone sinks you into its edges)
    const decks = decksFromJson(JSON.parse(readFileSync(WORLD + "decks.json", "utf8")));
    const deck = deckFloor(decks, v.x, v.z);
    expect(deck, "a deck there").toBeDefined();
    expect(v.y, `on the deck (ended at ${v.x.toFixed(1)}, ${v.y.toFixed(1)}, ${v.z.toFixed(1)}; the deck ${deck?.toFixed(2)})`).toBeCloseTo(Math.max(deck!, floor(v.x, v.z)), 1);
  });

  it("through the screens passage, from the ward out west to the outer ward", () => {
    setSolids(blocks!.buffer, 32);
    const { v, trail } = walkRoute(-12, 6.2, [{ mx: -1, my: 0, done: (p) => p.x < -28, seconds: 12 }]); // west, along z 6.2
    expect(trail.slice(0, 3), `${trail.length} steps in masonry`).toEqual([]);
    expect(v.x, "out in the outer ward").toBeLessThan(-26);
  });

  it("up the gate porch's stair to its top, at the gatehouse's first-floor door (castlePlan.ts)", () => {
    setSolids(blocks!.buffer, 32);
    // from the ward west of it: east to the stair's foot, south up it, east round the turn, north up to the top
    const { v, trail } = walkRoute(1, 5.8, [
      { mx: 1, my: 0, done: (p) => p.x > 4.2 },
      { mx: 0, my: 1, done: (p) => p.z > 9.7 },
      { mx: 1, my: 0, done: (p) => p.x > 7.2 },
      { mx: 0, my: -1, done: (p) => p.z < 5.5 },
    ]);
    expect(trail.slice(0, 3), `${trail.length} steps in masonry`).toEqual([]);
    expect(v.y, `on the porch's top (ended at ${v.x.toFixed(1)}, ${v.y.toFixed(1)}, ${v.z.toFixed(1)})`).toBeGreaterThan(63);
  });

  it("up the stair from the ward to the south curtain's walk (castlePlan.ts), and along it", () => {
    setSolids(blocks!.buffer, 32);
    // to the stair's foot (15.5, 15.25 from the ward to its west), up its first flight (south), its second (west),
    // then onto the walk (south) and along it (west)
    // east onto its foot, south up the first flight to its head, west up the second to its head (x 8.5), south
    // onto the walk, west along it
    const { v, trail } = walkRoute(13, 15.3, [
      { mx: 1, my: 0, seconds: 1.2 },
      { mx: 0, my: 1, seconds: 5 },
      { mx: -1, my: 0, done: (p) => p.x < 8.4 },
      { mx: 0, my: 1, done: (p) => p.z > 29 },
      { mx: -1, my: 0, done: (p) => p.x < 0 },
    ]);
    expect(trail.slice(0, 3), `${trail.length} steps in masonry`).toEqual([]);
    expect(v.y, `up on the walk (ended at ${v.x.toFixed(1)}, ${v.y.toFixed(1)}, ${v.z.toFixed(1)})`).toBeGreaterThan(floor(v.x, v.z) + 8);
    expect(v.z, "on the south curtain").toBeGreaterThan(28);
    expect(v.x, "along it, west").toBeLessThan(2);
  });
});
