import { expect, test } from "vitest";
import { SEA_LEVEL } from "../shared/look";
import { decodeHeights, sampleSurface } from "../world/heightmap";
import { tileKey, tileOf, tileOrigin } from "../world/tileGrid";
import { indexWater, parseWater, waterSurface } from "../world/water";
import { BOATS, type BoatKind } from "./boat";
import { BOARD_REACH } from "./boatSystem";
import { moorings } from "./moorings";

test("the moorings: the five kinds, where the spec puts them", () => {
  const kinds = new Set(moorings.map((m) => m.kind));
  for (const k of Object.keys(BOATS) as BoatKind[]) expect(kinds.has(k), k).toBe(true);
  expect(moorings.find((m) => m.kind === "rowing")?.where).toBe("the reservoir");
  expect(moorings.filter((m) => m.where === "Porthmadog harbour").map((m) => m.kind).sort()).toEqual(["jetski", "motor", "yacht"]);
  expect(moorings.filter((m) => m.where === "Harlech beach").map((m) => m.kind).sort()).toEqual(["dinghy", "dinghy", "jetski"]);
});

// the built world (public/world is built by the pipeline, not kept in git: checked where it's there; read with
// node's fs, reached without node's types, which the game's tsconfig leaves out)
type Fs = { existsSync(p: string): boolean; readFileSync(p: string, enc?: string): Uint8Array & string };
const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): Fs } }).process.getBuiltinModule("fs");
const { existsSync, readFileSync } = fs;
const dir = "public/regions/gogledd-cymru/";
test.skipIf(!existsSync(dir + "manifest.json") || !existsSync(dir + "coarse.bin"))("each mooring is on the water, bow to stern (the built world's ground and water)", () => {
  const m = JSON.parse(readFileSync(dir + "manifest.json", "utf8"));
  const n = m.coarse.samples;
  const all = readFileSync(dir + m.coarse.file) as Uint8Array;
  const per = n * n * 2;
  const tiles = new Map<string, Float32Array>();
  m.tiles.forEach((t: { tx: number; tz: number }, k: number) => {
    const buf = all.buffer.slice(all.byteOffset + k * per, all.byteOffset + (k + 1) * per) as ArrayBuffer;
    tiles.set(tileKey(t.tx, t.tz), decodeHeights(buf, n, m.height));
  });
  const ground = (x: number, z: number) => {
    const { tx, tz } = tileOf(x, z, m.tileSize);
    const h = tiles.get(tileKey(tx, tz));
    if (!h) return -100; // (no tile: the open sea)
    const o = tileOrigin(tx, tz, m.tileSize);
    return sampleSurface(h, n, m.tileSize / (n - 1), 1, x - o.x, z - o.z);
  };
  const water = indexWater(parseWater(JSON.parse(readFileSync(dir + m.water.file, "utf8"))));
  for (const b of moorings) {
    const fx = -Math.sin(b.heading), fz = -Math.cos(b.heading), half = BOATS[b.kind].length / 2;
    for (const s of [-half, 0, half]) {
      const x = b.x + fx * s, z = b.z + fz * s;
      expect(waterSurface(x, z, ground(x, z), SEA_LEVEL, water), `${b.kind} at ${b.where} (${x.toFixed(0)}, ${z.toFixed(0)})`).toBeDefined();
    }
    // and lying by the bank: dry land within boarding reach of its middle (you step aboard from the shore)
    const reach = half + BOARD_REACH - 0.3;
    let dry = false;
    for (let a = 0; a < 32 && !dry; a++) {
      const x = b.x + Math.cos((a * Math.PI) / 16) * reach, z = b.z + Math.sin((a * Math.PI) / 16) * reach;
      dry = waterSurface(x, z, ground(x, z), SEA_LEVEL, water) === undefined;
    }
    expect(dry, `${b.kind} at ${b.where}: by the bank`).toBe(true);
  }
}, 60_000); // (it reads the whole built world: seconds, and more on a busy machine)
