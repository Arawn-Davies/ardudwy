import { expect, test } from "vitest";
import { createPlayer, goneDown, look } from "./port";

const places = { places: [{ name: "Harlech", kind: "town", x: 0, z: 0 }], areas: [] };
const flat = () => 10;
const still = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, run: false, jump: false };

test("the player stands on the ground they're given and walks forward with the stick", () => {
  const p = createPlayer(0, 0, flat, places);
  const a = p.step(still, 1 / 60);
  expect(a.y).toBe(10);
  let v = a;
  for (let k = 0; k < 60; k++) v = p.step({ ...still, moveY: -1 }, 1 / 60); // stick up: forward (north, -z)
  expect(v.z).toBeLessThan(-2);
  expect(v.camera.z).toBeGreaterThan(v.z); // the camera behind
});

test("the place name and the language are the web game's own", () => {
  expect(createPlayer(0, 0, flat, places).step(still, 0.016).place).toBe("Harlech · Lower Town");
  expect(createPlayer(0, 0, () => 60, places, "cy").step(still, 0.016).place).toBe("Harlech · Y Dref Uchaf");
  expect(goneDown(0, "cy")).toBe("WEDI MEDDWI");
});

test("the look comes from the shared module", () => {
  expect(look.SEA_LEVEL).toBe(0.4);
  expect(look.COVER_COLOURS.grass).toBe(0x5d7b42);
});

import { createSky } from "./port";

test("the sky: the web game's clock, weather and light", () => {
  const sky = createSky(12 * 60, 20000);
  const noon = sky.tick(0.016);
  expect(noon.time).toBe("12:00");
  expect(noon.night).toBe(0);
  sky.setTime(0);
  expect(sky.tick(0.016).night).toBeGreaterThan(0.5);
});

/** A solids.bin as the bake writes it: footprints, how many are buildings, how many fences after them. */
function solidsBin(footprints: number[][], built: number, fenced: number, top = 30, open: number[][] = [], lintel = 13): ArrayBuffer {
  const values = footprints.reduce((s, f) => s + f.length, 0);
  const buf = new ArrayBuffer(4 + footprints.length * 4 + values * 4 + 8 + built * 4 + (open.length ? 4 + open.length * 10 * 4 : 0));
  const v = new DataView(buf);
  let at = 0;
  v.setUint32(at, footprints.length, true);
  at += 4;
  for (const f of footprints) {
    v.setUint32(at, f.length, true);
    at += 4;
    for (const x of f) (v.setFloat32(at, x, true), (at += 4));
  }
  v.setUint32(at, built, true);
  v.setUint32(at + 4, fenced, true);
  for (let k = 0; k < built; k++) v.setFloat32(at + 8 + k * 4, top, true);
  // the castle's passages (a mapped path through them): eight values, a top and a lintel
  if (open.length) {
    at += 8 + built * 4;
    v.setUint32(at, open.length, true);
    at += 4;
    for (const f of open) for (const x of [...f, top, lintel]) (v.setFloat32(at, x, true), (at += 4));
  }
  return buf;
}
const square = (x0: number, z0: number, x1: number, z1: number) => [x0, z0, x1, z0, x1, z1, x0, z1];

test("a wall (the castle's, a building's) stops you, walking or jumping", async () => {
  const { setSolids } = await import("./port");
  // a building 5 m north (z -5 to -15) and a fence far off
  setSolids(solidsBin([square(-10, -15, 10, -5), square(100, 100, 101, 100.2)], 1, 1), 64);
  for (const jump of [false, true]) {
    const p = createPlayer(0, 0, flat, places);
    let v = p.step(still, 1 / 60);
    for (let k = 0; k < 240; k++) v = p.step({ ...still, moveY: -1, jump: jump && k % 30 === 0 }, 1 / 60);
    expect(v.z, jump ? "jumping" : "walking").toBeGreaterThan(-5);
  }
});

test("you can stand and walk on a wall's top (the castle's wall-walk), and fall off its end", async () => {
  const { setSolids } = await import("./port");
  // a wall 4 m wide (x -2 to 2), 30 m long (z -40 to -10), its top 1.5 m over the ground (at 10): too high
  // to step up onto, low enough for the free camera to come down onto it in a test
  setSolids(solidsBin([square(-2, -40, 2, -10), square(100, 100, 101, 100.2)], 1, 1, 11.5), 64);
  const p = createPlayer(0, 0, flat, places);
  let v = p.step(still, 1 / 60);
  // walking into it from the ground: it stops you
  for (let k = 0; k < 240; k++) v = p.step({ ...still, moveY: -1 }, 1 / 60);
  expect(v.z, "stopped at its foot").toBeGreaterThan(-10);
  // the free camera, over the wall, and out of it there (as you did, flying and landing on top)
  v = p.step({ ...still, fly: true } as never, 1 / 60);
  for (let k = 0; k < 600 && v.camera.z > -25; k++) v = p.step({ ...still, moveY: -1 } as never, 1 / 60);
  expect(v.camera.z, "flown over it").toBeLessThan(-12);
  expect(v.camera.y, "above its top").toBeGreaterThan(11.5);
  v = p.step({ ...still, fly: true } as never, 1 / 60);
  for (let k = 0; k < 120; k++) v = p.step(still, 1 / 60);
  expect(v.y, "standing on its top").toBeCloseTo(11.5, 1);
  // along it, north, and off its far end
  const along = v.z;
  for (let k = 0; k < 60; k++) v = p.step({ ...still, moveY: -1 }, 1 / 60);
  expect(v.z, "walked along it").toBeLessThan(along - 1);
  expect(v.y, "still on its top").toBeCloseTo(11.5, 1);
  for (let k = 0; k < 900 && v.z > -45; k++) v = p.step({ ...still, moveY: -1 }, 1 / 60);
  for (let k = 0; k < 120; k++) v = p.step(still, 1 / 60);
  expect(v.z).toBeLessThan(-40);
  expect(v.y, "fallen off to the ground").toBeCloseTo(10, 1);
});

test("a stretch of wall-walk a path is mapped along (left open below) holds you up too", async () => {
  const { setSolids } = await import("./port");
  // the wall's south half solid, its north half open (a path mapped along it): the same top all along
  setSolids(solidsBin([square(-2, -25, 2, -10), square(100, 100, 101, 100.2)], 1, 1, 11.5, [square(-2, -40, 2, -25)]), 64);
  const p = createPlayer(0, 0, flat, places);
  let v = p.step(still, 1 / 60);
  v = p.step({ ...still, fly: true } as never, 1 / 60);
  for (let k = 0; k < 600 && v.camera.z > -15; k++) v = p.step({ ...still, moveY: -1 } as never, 1 / 60);
  v = p.step({ ...still, fly: true } as never, 1 / 60);
  for (let k = 0; k < 120; k++) v = p.step(still, 1 / 60);
  expect(v.y, "on the top").toBeCloseTo(11.5, 1);
  for (let k = 0; k < 900 && v.z > -35; k++) v = p.step({ ...still, moveY: -1 }, 1 / 60);
  expect(v.z, "along the open stretch").toBeLessThan(-30);
  expect(v.y, "still on its top").toBeCloseTo(11.5, 1);
});

test("up on the walls, a higher stretch left open below stops you as a solid one would, not swallows you", async () => {
  const { setSolids } = await import("./port");
  // the wall-walk (solid, top 11.5) with a higher stretch north of it (open below for a path, top 12.5)
  const bin = solidsBin([square(-2, -25, 2, -10), square(100, 100, 101, 100.2)], 1, 1, 11.5, [square(-2, -40, 2, -25)]);
  // (the open stretch's top: a metre above the wall-walk's)
  const v8 = new DataView(bin);
  v8.setFloat32(bin.byteLength - 8, 12.5, true);
  v8.setFloat32(bin.byteLength - 4, 11, true); // (its lintel: under the wall-walk's feet plus your height)
  setSolids(bin, 64);
  const p = createPlayer(0, 0, flat, places);
  let v = p.step(still, 1 / 60);
  v = p.step({ ...still, fly: true } as never, 1 / 60);
  for (let k = 0; k < 600 && v.camera.z > -15; k++) v = p.step({ ...still, moveY: -1 } as never, 1 / 60);
  v = p.step({ ...still, fly: true } as never, 1 / 60);
  for (let k = 0; k < 120; k++) v = p.step(still, 1 / 60);
  expect(v.y, "on the wall-walk").toBeCloseTo(11.5, 1);
  for (let k = 0; k < 600; k++) v = p.step({ ...still, moveY: -1 }, 1 / 60); // north, into the higher stretch
  expect(v.y, "not dropped into it").toBeGreaterThan(11.4);
  expect(v.z, "stopped at it").toBeGreaterThan(-25.5);
});

test("on the ground, you walk under a passage's lintel (the gateway), through the wall", async () => {
  const { setSolids } = await import("./port");
  // a wall across your way (x -10 to 10, z -12 to -8, top 20) with a passage through it (x -1 to 1, lintel 13)
  const wall = [square(-10, -12, -1, -8), square(1, -12, 10, -8), square(100, 100, 101, 100.2)];
  setSolids(solidsBin(wall, 2, 1, 20, [square(-1, -12, 1, -8)], 13), 64);
  const p = createPlayer(0, 0, flat, places);
  let v = p.step(still, 1 / 60);
  for (let k = 0; k < 480; k++) v = p.step({ ...still, moveY: -1 }, 1 / 60);
  expect(v.z, "through the gateway").toBeLessThan(-14);
  expect(v.y, "on the ground").toBeCloseTo(10, 1);
});
