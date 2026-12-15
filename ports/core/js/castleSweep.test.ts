/**
 * The castle swept with the ports' own walking, against the baked world (ports/build/world: skipped where it
 * isn't baked): a walker stood on every one of the castle's tops, and on the ground all round and through it,
 * walking off each way. At no step may your body be inside masonry: a block drawn from its bottom to its top
 * that reaches above your knees (half a metre over your feet) and starts below your head. Never through a
 * wall, never dropped into one. (Judged here on its own, from what's drawn: not by the rule under test.)
 */
import { existsSync, readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { type Spans, buildObstacleIndex } from "../../../src/world/obstacles";
import { tileKey } from "../../../src/world/tileGrid";
import { WALKER_RADIUS } from "../../../src/player/walker";
import { createPlayer, loadGame, setSolids } from "../../../src/shared/port";

const WORLD = "ports/build/world/";
const baked = existsSync(WORLD + "solids.bin") && existsSync(WORLD + "floor.bin") && existsSync(WORLD + "pack.json");

/** The baked floor (floor.bin), as the native game reads it: the ground under the castle. */
function bakedFloor() {
  const f = JSON.parse(readFileSync(WORLD + "pack.json", "utf8")).floor;
  const raw = readFileSync(WORLD + f.file);
  const grid = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  const n = f.samples;
  const index = new Map<string, number>(f.tiles.map(([tx, tz]: [number, number], k: number) => [`${tx},${tz}`, k]));
  return (x: number, z: number) => {
    const tx = Math.floor(x / f.tileSize), tz = Math.floor(z / f.tileSize);
    const k = index.get(`${tx},${tz}`);
    if (k === undefined) return 0;
    const fx = (x - tx * f.tileSize) / f.step, fz = (z - tz * f.tileSize) / f.step;
    const i = Math.min(Math.floor(fx), n - 2), j = Math.min(Math.floor(fz), n - 2);
    const u = fx - i, v = fz - j;
    const h = (a: number, b: number) => grid[k * n * n + b * n + a] * f.height.scale + f.height.offset;
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
  };
}

/** The baked blocks: footprints, the buildings' and castle's spans, and the castle's 1 m cells. */
function bakedBlocks() {
  const b = readFileSync(WORLD + "solids.bin");
  const buffer = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const v = new DataView(buffer);
  const n = v.getUint32(0, true);
  const footprints: number[][] = [];
  let at = 4;
  for (let k = 0; k < n; k++) {
    const len = v.getUint32(at, true);
    footprints.push(Array.from({ length: len }, (_, i) => v.getFloat32(at + 4 + i * 4, true)));
    at += 4 + len * 4;
  }
  const built = v.getUint32(at, true);
  const tops = Array.from({ length: built }, (_, k) => v.getFloat32(at + 8 + k * 4, true));
  const bottoms = new Array<number>(built).fill(-Infinity);
  let o = at + 8 + built * 4;
  const m = o + 4 <= buffer.byteLength ? v.getUint32(o, true) : 0;
  o += 4;
  for (let k = 0; k < m; k++, o += 8) bottoms[v.getUint32(o, true)] = v.getFloat32(o + 4, true);
  const spans: Spans = new Map(footprints.slice(0, built).map((f, k) => [f, { bottom: bottoms[k], top: tops[k] }]));
  const cells = footprints.slice(0, built).flatMap((f, k) => (Math.abs(f[2] - f[0] - 1) < 1e-3 && Math.abs(f[5] - f[3] - 1) < 1e-3 ? [{ x: f[0] + 0.5, z: f[1] + 0.5, top: tops[k] }] : []));
  return { buffer, footprints, spans, cells, index: buildObstacleIndex(footprints, 32) };
}

describe.skipIf(!baked)("the castle, swept (the baked world)", () => {
  const still = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, run: false, jump: false };
  const places = { places: [{ name: "Harlech", kind: "town", x: 0, z: 0 }], areas: [] };
  const blocks = baked ? bakedBlocks() : undefined;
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
    for (let cx = Math.floor((x - r) / 32); cx <= Math.floor((x + r) / 32); cx++)
      for (let cz = Math.floor((z - r) / 32); cz <= Math.floor((z + r) / 32); cz++) near.push(...(index.chunks.get(tileKey(cx, cz)) ?? []));
    for (const f of new Set(near)) {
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
  /** Stand a walker at (x, y, z) (as a save puts you), walk it each way, and list every step in masonry. */
  const sweepFrom = (x: number, y: number, z: number) => {
    const out: string[] = [];
    for (const [mx, my] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const p = createPlayer(x, z, floor, places);
      p.step(still, 1 / 60);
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
    expect(blocks!.cells.length, "the castle's cells").toBeGreaterThan(1000);
    expect(started, "walks begun stood on the tops").toBeGreaterThan(blocks!.cells.length * 4 * 0.9);
    expect(bad.slice(0, 10), `${bad.length} of ${blocks!.cells.length * 4} walks went into masonry`).toEqual([]);
  }, 600_000);

  it("on the ground all round it and through its passages: never through a wall", () => {
    setSolids(blocks!.buffer, 32);
    const bad: string[] = [];
    for (let x = -45; x <= 45; x += 3) for (let z = -45; z <= 50; z += 3) if (!inMasonry(x, z, floor(x, z))) bad.push(...sweepFrom(x, floor(x, z), z));
    expect(bad.slice(0, 10), `${bad.length} walks went into masonry`).toEqual([]);
  }, 600_000);
});
