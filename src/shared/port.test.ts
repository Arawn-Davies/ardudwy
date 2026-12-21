import { expect, test } from "vitest";
import { createPlayer, goneDown, look, teleport } from "./port";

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

test("flying the free camera, where you are (the map, the streaming, the place) is the camera, as the web game's", () => {
  const p = createPlayer(0, 0, flat, places);
  let v = p.step(still, 1 / 60);
  v = p.step({ ...still, fly: true } as never, 1 / 60);
  for (let k = 0; k < 300; k++) v = p.step({ ...still, moveY: -1 } as never, 1 / 60);
  expect(Math.hypot(v.camera.x, v.camera.z)).toBeGreaterThan(20);
  expect(v.x).toBeCloseTo(v.camera.x, 3);
  expect(v.z).toBeCloseTo(v.camera.z, 3);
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

/** A solid as the bake writes it: a footprint, its top, and where its masonry starts (a passage's lintel). */
type Block = { f: number[]; top: number; bottom?: number };
const square = (x0: number, z0: number, x1: number, z1: number) => [x0, z0, x1, z0, x1, z1, x0, z1];
const FAR_FENCE = square(100, 100, 101, 100.2);
/** A solids.bin as the bake writes it: the blocks (buildings, the castle), a fence, their tops, the raised bottoms. */
function blocksBin(blocks: Block[]): ArrayBuffer {
  const footprints = [...blocks.map((b) => b.f), FAR_FENCE];
  const raised = blocks.flatMap((b, k) => (b.bottom !== undefined ? [[k, b.bottom]] : []));
  const values = footprints.reduce((s, f) => s + f.length, 0);
  const buf = new ArrayBuffer(4 + footprints.length * 4 + values * 4 + 8 + blocks.length * 4 + 4 + raised.length * 8);
  const v = new DataView(buf);
  let at = 0;
  v.setUint32(at, footprints.length, true);
  at += 4;
  for (const f of footprints) {
    v.setUint32(at, f.length, true);
    at += 4;
    for (const x of f) (v.setFloat32(at, x, true), (at += 4));
  }
  v.setUint32(at, blocks.length, true);
  v.setUint32(at + 4, 1, true); // (the one fence)
  at += 8;
  for (const b of blocks) (v.setFloat32(at, b.top, true), (at += 4));
  v.setUint32(at, raised.length, true);
  at += 4;
  for (const [k, bottom] of raised) (v.setUint32(at, k, true), v.setFloat32(at + 4, bottom, true), (at += 8));
  return buf;
}
/** Out of the free camera at (x, z), from high over it: where you land. */
function landAt(p: ReturnType<typeof createPlayer>, x: number, z: number, high: number) {
  let v = p.step(still, 1 / 60);
  v = p.step({ ...still, fly: true } as never, 1 / 60);
  const c = (q: number) => Math.max(-1, Math.min(1, q));
  for (let k = 0; k < 600 && v.camera.y < high; k++) v = p.step({ ...still, jump: true } as never, 1 / 60);
  // (holding its height on the way: the free camera stops when you let go, so it no longer coasts up past it)
  for (let k = 0; k < 1500; k++) v = p.step({ ...still, moveY: -c((v.camera.z - z) / 2), moveX: c((x - v.camera.x) / 2), jump: v.camera.y < high } as never, 1 / 60);
  v = p.step({ ...still, fly: true } as never, 1 / 60);
  for (let k = 0; k < 180; k++) v = p.step(still, 1 / 60);
  return v;
}

test("a wall (the castle's, a building's) stops you, walking or jumping", async () => {
  const { setSolids } = await import("./port");
  setSolids(blocksBin([{ f: square(-10, -15, 10, -5), top: 30 }]), 64);
  for (const jump of [false, true]) {
    const p = createPlayer(0, 0, flat, places);
    let v = p.step(still, 1 / 60);
    for (let k = 0; k < 240; k++) v = p.step({ ...still, moveY: -1, jump: jump && k % 30 === 0 }, 1 / 60);
    expect(v.z, jump ? "jumping" : "walking").toBeGreaterThan(-5);
  }
});

test("you can stand and walk on a wall's top (the castle's wall-walk), and fall off its end", async () => {
  const { setSolids } = await import("./port");
  // a wall 4 m wide, 30 m long, its top 1.5 m over the ground (at 10): too high to step up onto
  setSolids(blocksBin([{ f: square(-2, -40, 2, -10), top: 11.5 }]), 64);
  const p = createPlayer(0, 0, flat, places);
  let v = p.step(still, 1 / 60);
  for (let k = 0; k < 240; k++) v = p.step({ ...still, moveY: -1 }, 1 / 60);
  expect(v.z, "stopped at its foot").toBeGreaterThan(-10);
  v = landAt(p, 0, -20, 14);
  expect(v.y, "standing on its top").toBeCloseTo(11.5, 1);
  for (let k = 0; k < 60; k++) v = p.step({ ...still, moveY: -1 }, 1 / 60);
  expect(v.z, "walked along it").toBeLessThan(-21);
  expect(v.y, "still on its top").toBeCloseTo(11.5, 1);
  for (let k = 0; k < 900 && v.z > -45; k++) v = p.step({ ...still, moveY: -1 }, 1 / 60);
  for (let k = 0; k < 120; k++) v = p.step(still, 1 / 60);
  expect(v.z).toBeLessThan(-40);
  expect(v.y, "fallen off to the ground").toBeCloseTo(10, 1);
});

test("a passage's top is a wall-walk like any other", async () => {
  const { setSolids } = await import("./port");
  setSolids(blocksBin([{ f: square(-2, -25, 2, -10), top: 11.5 }, { f: square(-2, -40, 2, -25), top: 11.5, bottom: 10.5 }]), 64);
  const p = createPlayer(0, 0, flat, places);
  let v = landAt(p, 0, -15, 14);
  expect(v.y, "on the top").toBeCloseTo(11.5, 1);
  for (let k = 0; k < 900 && v.z > -35; k++) v = p.step({ ...still, moveY: -1 }, 1 / 60);
  expect(v.z, "along the passage's top").toBeLessThan(-30);
  expect(v.y, "still on its top").toBeCloseTo(11.5, 1);
});

test("on the ground, you walk under a passage's lintel (the gateway), through the wall", async () => {
  const { setSolids } = await import("./port");
  setSolids(blocksBin([{ f: square(-10, -12, -1, -8), top: 20 }, { f: square(1, -12, 10, -8), top: 20 }, { f: square(-1, -12, 1, -8), top: 20, bottom: 13 }]), 64);
  const p = createPlayer(0, 0, flat, places);
  let v = p.step(still, 1 / 60);
  for (let k = 0; k < 480; k++) v = p.step({ ...still, moveY: -1 }, 1 / 60);
  expect(v.z, "through the gateway").toBeLessThan(-14);
  expect(v.y, "on the ground").toBeCloseTo(10, 1);
});

test("a wall of the castle's 1 m cells stops you walking along the seam between two rows of them", async () => {
  const { setSolids } = await import("./port");
  const cells: Block[] = [];
  for (let x = -6; x < -1; x++) for (let z = -2; z < 2; z++) cells.push({ f: square(x, z, x + 1, z + 1), top: 30 });
  setSolids(blocksBin(cells), 64);
  for (const z of [0, 1, -1]) {
    const p = createPlayer(2, z, flat, places);
    let v = p.step(still, 1 / 60);
    for (let k = 0; k < 300; k++) v = p.step({ ...still, moveX: -1 }, 1 / 60);
    expect(v.x, `along z = ${z}`).toBeGreaterThan(-1.05);
  }
});

test("up on the walls, a taller passage's masonry stops you, walking or jumping, along the seams too (the castle's inner wall)", async () => {
  const { setSolids } = await import("./port");
  // as at x 11.2, z 4 in the castle: you on a passage's top (63.5, lintel 61.5), a taller one west (75.5);
  // the ground 58.5 below; all in 1 m cells
  const cells: Block[] = [];
  for (let z = 2; z < 7; z++) {
    for (let x = 11; x < 14; x++) cells.push({ f: square(x, z, x + 1, z + 1), top: 63.5, bottom: 61.5 });
    for (let x = 8; x < 11; x++) cells.push({ f: square(x, z, x + 1, z + 1), top: 75.5, bottom: 61.5 });
  }
  setSolids(blocksBin(cells), 64);
  for (const z of [4, 3.99, 4.01, 4.5]) {
    for (const jump of [false, true]) {
      const p = createPlayer(12.5, 20, () => 58.5, places);
      let v = landAt(p, 11.8, z, 66);
      expect(v.y, `on the top (z ${v.z.toFixed(2)})`).toBeCloseTo(63.5, 1);
      for (let k = 0; k < 400; k++) v = p.step({ ...still, moveX: -1, jump: jump && k % 20 === 0 }, 1 / 60);
      expect(v.x, `stopped (z ${z}, jump ${jump})`).toBeGreaterThan(10.6);
      expect(v.y, `still up there (z ${z}, jump ${jump})`).toBeGreaterThan(63.4);
    }
  }
});

test("the hints name the keyboard's keys after the keyboard's used, the controller's buttons after it", async () => {
  const { keyedHint } = await import("./port");
  expect(keyedHint("Y: fly your aircraft", true)).toBe("E: fly your aircraft");
  expect(keyedHint("Y: fly your aircraft", false)).toBe("Y: fly your aircraft");
  expect(keyedHint("Y: get in", true)).toBe("E: get in");
  expect(keyedHint("RB to choose it, X to take it", true)).toBe("T to choose it, G to take it");
  expect(keyedHint("Yr Hebog", true)).toBe("Yr Hebog"); // (a name, not a button)
});

test("a footbridge 1.5 m wide (the castle's) is stood on all the way across, however coarse the host's floor", async () => {
  const { setDecks, setSolids } = await import("./port");
  const { buildBridges, decksToJson } = await import("../world/bridges");
  setSolids(blocksBin([]), 64);
  // a ditch 6 m deep (the host's floor, sampled too coarsely to show the bridge) and a footbridge over it at 10
  const ditch = (x: number) => (x > 2 && x < 18 ? 4 : 10);
  const foot = buildBridges([{ points: [0, 0, 20, 0], width: 1.5 }], () => 10, -100);
  setDecks(JSON.parse(JSON.stringify(decksToJson({ road: foot }))));
  for (const z of [0, 0.5, -0.5]) {
    const p = createPlayer(0, z, (x) => ditch(x), places);
    let v = p.step(still, 1 / 60);
    for (let k = 0; k < 240; k++) v = p.step({ ...still, moveX: 1 }, 1 / 60); // east, across
    expect(v.x, `across (z ${z})`).toBeGreaterThan(8);
    expect(v.y, `on the deck (z ${z})`).toBeCloseTo(10, 1);
  }
  setDecks(undefined);
});

test("the steps up to a door are walked up, a riser at a time, to the sill", async () => {
  const { setSolids } = await import("./port");
  // a flight of 7 (0.2 m risers, 0.28 m treads) climbing north (-z) from the street at 10 to a door sill at 11.4
  const steps: Block[] = [];
  for (let k = 0; k < 7; k++) steps.push({ f: square(-0.7, -(7 - k) * 0.28, 0.7, -(6 - k) * 0.28), top: 11.4 - k * 0.2, bottom: 9.9 });
  steps.push({ f: square(-5, -10, 5, -1.96), top: 11.4 }); // (the house beyond, its floor level with the sill)
  setSolids(blocksBin(steps), 64);
  const p = createPlayer(0, 3, flat, places);
  let v = p.step(still, 1 / 60);
  let highest = 10;
  for (let k = 0; k < 240; k++) (v = p.step({ ...still, moveY: -1 }, 1 / 60)), (highest = Math.max(highest, v.y));
  expect(highest, "up the steps").toBeGreaterThan(11.3);
});

test("going in, you're told the keys you're using: E on a keyboard, Y on a controller", async () => {
  const { setBuildings, setSolids } = await import("./port");
  setSolids(blocksBin([]), 64);
  setBuildings({ buildings: [{ id: 7, kind: "house", base: 10, top: 18, points: [-4, -10, 4, -10, 4, -2, -4, -2], door: [0, -2] }] });
  for (const [keyboard, key] of [[true, "E"], [false, "Y"]] as const) {
    const p = createPlayer(0, -0.8, flat, places);
    let v = p.step({ ...still, keyboard } as never, 1 / 60);
    // (in: one E, or two where the last test left someone inside, the indoors being the port's own)
    for (let tries = 0; tries < 2 && !/at the door to leave/.test(v.hint ?? ""); tries++) {
      v = p.step({ ...still, use: true, keyboard } as never, 1 / 60);
      for (let k = 0; k < 5; k++) v = p.step({ ...still, keyboard } as never, 1 / 60);
    }
    expect(v.hint, `${keyboard ? "keyboard" : "controller"}: ${v.hint}`).toContain(`${key} at the door to leave`);
  }
});

test("indoors the camera stays in the room, whichever way you turn: inside its walls, under its ceiling", async () => {
  const { setBuildings, setSolids } = await import("./port");
  setSolids(blocksBin([]), 64);
  // a small room, 3 m by 3 m: a long follow camera would be out through a wall at once
  setBuildings({ buildings: [{ id: 8, kind: "house", base: 10, top: 16, points: [-1.5, -4.5, 1.5, -4.5, 1.5, -1.5, -1.5, -1.5], door: [0, -1.5] }] });
  const p = createPlayer(0, -0.8, flat, places);
  let v = p.step({ ...still, keyboard: true } as never, 1 / 60);
  for (let tries = 0; tries < 2 && !/at the door to leave/.test(v.hint ?? ""); tries++) {
    v = p.step({ ...still, use: true, keyboard: true } as never, 1 / 60);
    for (let k = 0; k < 5; k++) v = p.step({ ...still, keyboard: true } as never, 1 / 60);
  }
  expect(v.hint).toContain("at the door to leave");
  for (let k = 0; k < 240; k++) {
    v = p.step({ ...still, lookX: 1, lookY: k < 120 ? 1 : -1 }, 1 / 60);
    expect(Math.abs(v.camera.x), `camera x at step ${k}`).toBeLessThanOrEqual(1.5);
    expect(v.camera.z, `camera z at step ${k}`).toBeLessThanOrEqual(-1.5);
    expect(v.camera.z, `camera z at step ${k}`).toBeGreaterThanOrEqual(-4.5);
    expect(v.camera.y - v.y, `camera height at step ${k}`).toBeLessThanOrEqual(2.2 + 1e-6);
  }
});

test("walked into a lake you swim (head and shoulders out, slowly), and climb out on the far bank", async () => {
  const { SWIM_SINK } = await import("../player/walker");
  const { setSolids, setWater, setBuildings } = await import("./port");
  setSolids(blocksBin([]), 64);
  setBuildings({ buildings: [] });
  // a lake 10 m across (z -15 to -5) at the ground's own level, as the survey sees one: its surface
  setWater({ water: [{ id: 9, level: 10, points: [-50, -15, 50, -15, 50, -5, -50, -5] }] });
  const p = createPlayer(0, 0, flat, places);
  let v = p.step(still, 1 / 60);
  let lowest = Infinity, swumAt = 0;
  for (let k = 0; k < 60 * 30 && v.z > -20; k++) {
    v = p.step({ ...still, moveY: -1 }, 1 / 60);
    if (v.z < -7 && v.z > -13) (lowest = Math.min(lowest, v.y)), swumAt++;
  }
  expect(lowest, "swimming: feet SWIM_SINK under the surface").toBeCloseTo(10 - SWIM_SINK, 1);
  expect(swumAt / 60, "slower across the water than walking (6 m at a walk is about 4 s)").toBeGreaterThan(5);
  expect(v.z, "out on the far bank").toBeLessThan(-16);
  expect(v.y).toBeCloseTo(10, 1);
  setWater({ water: [] });
});

test("a new player starts outdoors, even where the last one was left inside a building", async () => {
  const { setBuildings, setSolids } = await import("./port");
  setSolids(blocksBin([]), 64);
  setBuildings({ buildings: [{ id: 11, kind: "house", base: 10, top: 16, points: [-3, -8, 3, -8, 3, -2, -3, -2], door: [0, -2] }] });
  const first = createPlayer(0, -0.8, flat, places);
  let v = first.step({ ...still, keyboard: true } as never, 1 / 60);
  for (let tries = 0; tries < 2 && !/at the door to leave/.test(v.hint ?? ""); tries++) {
    v = first.step({ ...still, use: true, keyboard: true } as never, 1 / 60);
    for (let k = 0; k < 5; k++) v = first.step({ ...still, keyboard: true } as never, 1 / 60);
  }
  expect(v.hint).toContain("at the door to leave");
  const second = createPlayer(0, 20, flat, places);
  let w = second.step(still, 1 / 60);
  for (let k = 0; k < 120; k++) w = second.step({ ...still, moveY: -1 }, 1 / 60);
  expect(w.z, "walking freely outdoors, not held in the first one's room").toBeLessThan(18);
  setBuildings({ buildings: [] });
});

test("on foot there's no nitrous bar (the tank's -1); it's a vehicle's", () => {
  const p = createPlayer(0, 0, flat, places);
  const v = p.step(still, 1 / 60);
  expect(v.nitroTank).toBe(-1);
  expect(v.nitroOn).toBe(false);
});

test("your car is parked on dry ground, never in a lake beside you (the reservoir's edge)", async () => {
  const { setSolids, setWater, setBuildings, mapMarks } = await import("./port");
  setSolids(blocksBin([]), 64);
  setBuildings({ buildings: [] });
  // a lake from 1 m east of you to 60 m on, every way north and south: the spot beside you (4 m east) is in it
  setWater({ water: [{ id: 9, level: 10, points: [1, -60, 60, -60, 60, 60, 1, 60] }] });
  const p = createPlayer(0, 0, flat, places);
  p.step(still, 1 / 60);
  const car = (JSON.parse(mapMarks()) as [number, number, number, number, string][]).find((m) => m[4] === "square" && m[2] === 0xd02a30);
  expect(car, "your car's on the map").toBeDefined();
  expect(car![0], "west of the lake's edge, with room for its length across it").toBeLessThan(1 - 0.9);
  setWater({ water: [] });
});

test("natively, a carriage's ceiling lights and lit window band glow after dark even if first seen by day", async () => {
  const THREE = await import("three");
  const { meshShape } = await import("./port");
  const { buildTrainCar } = await import("../world/trainService");
  const car = buildTrainCar(false); // (as built: by day, nothing emissive)
  for (const name of ["ceilingLights", "trainWindows"]) expect(meshShape(car.getObjectByName(name) as InstanceType<typeof THREE.Mesh>).glow, name).toBe(1);
  expect(meshShape(car.getObjectByName("trainWindowsInside") as InstanceType<typeof THREE.Mesh>).glow).toBe(0); // (the glass from inside: never)
});

test("natively, a building behind you stops the camera this side of its wall, as the web game's", async () => {
  const { setSolids } = await import("./port");
  setSolids(blocksBin([{ f: square(-10, 1.5, 10, 12), top: 30 }]), 64);
  const p = createPlayer(0, 0, flat, places);
  let v = p.step(still, 1 / 60);
  for (let k = 0; k < 30; k++) v = p.step(still, 1 / 60);
  expect(v.camera.z).toBeLessThan(1.5);
  setSolids(blocksBin([]), 64);
});

test("natively, you get into a boat from the bank, it goes where you steer it, and you get out over the side", async () => {
  // the sea west of x = -1291 by Harlech beach, its dinghies moored there (boats/moorings.json)
  const shore = (x: number) => (x < -1291 ? -3 : 2);
  const p = createPlayer(-1289.5, -174.5, shore, places);
  for (let k = 0; k < 10; k++) p.step(still, 1 / 60);
  expect(p.step(still, 1 / 60).hint).toMatch(/boat|dinghy/i);
  let v = p.step({ ...still, use: true }, 1 / 60);
  for (let k = 0; k < 5; k++) v = p.step(still, 1 / 60);
  const at = { x: v.x, z: v.z };
  expect(Math.hypot(at.x + 1293.5, at.z + 174.5)).toBeLessThan(2.5); // (sat in it)
  // W, turned out to sea (A/D steers): it goes, and you with it, sat in it, the camera behind it
  for (let k = 0; k < 60 * 6; k++) v = p.step({ ...still, moveY: -1, moveX: k < 120 ? -1 : 0 }, 1 / 60);
  expect(Math.hypot(v.x - at.x, v.z - at.z)).toBeGreaterThan(8);
  expect(v.x).toBeLessThan(-1291);
  expect(Math.hypot(v.camera.x - v.x, v.camera.z - v.z)).toBeGreaterThan(4);
  // out: no dry land beside it out there, so over the side, swimming
  v = p.step({ ...still, use: true }, 1 / 60);
  for (let k = 0; k < 30; k++) v = p.step(still, 1 / 60);
  expect(v.x).toBeLessThan(-1291);
  v = p.step({ ...still, moveY: -1 }, 1 / 60);
  expect(v.mode).toBe("walk");
});

test("natively, teleported (the console, the map, the menu, coming round) from a boat, you're out of it and there", () => {
  const shore = (x: number) => (x < -1291 ? -3 : 2);
  const p = createPlayer(-1290.5, -180.5, shore, places); // (by the second dinghy: earlier tests left a car by the first)
  for (let k = 0; k < 10; k++) p.step(still, 1 / 60);
  let v = p.step({ ...still, use: true }, 1 / 60);
  for (let k = 0; k < 5; k++) v = p.step(still, 1 / 60);
  expect(v.hint).toMatch(/go and steer/i); // (sat in it)
  teleport(-1200, -150);
  for (let k = 0; k < 10; k++) v = p.step(still, 1 / 60);
  expect(Math.hypot(v.x + 1200, v.z + 150)).toBeLessThan(1);
  // and walking off from there on foot, not steering a boat
  for (let k = 0; k < 60; k++) v = p.step({ ...still, moveY: -1 }, 1 / 60);
  expect(Math.hypot(v.x + 1200, v.z + 150)).toBeGreaterThan(1);
  expect(Math.hypot(v.x + 1200, v.z + 150)).toBeLessThan(12);
});

test("natively, in the yacht A takes the sail down, once a press, and sets it again", () => {
  // Porthmadog harbour, the yacht moored at (-1215, -7086) (boats/moorings.json); the quay east of x = -1212
  const harbour = (x: number) => (x < -1212 ? -3 : 2);
  const p = createPlayer(-1210.5, -7086, harbour, places);
  for (let k = 0; k < 10; k++) p.step(still, 1 / 60);
  expect(p.step(still, 1 / 60).hint).toMatch(/yacht/i);
  let v = p.step({ ...still, use: true }, 1 / 60);
  for (let k = 0; k < 300; k++) v = p.step(still, 1 / 60); // (the hint of getting in gone)
  v = p.step({ ...still, jump: true }, 1 / 60);
  v = p.step({ ...still, jump: true }, 1 / 60); // (held: still only the once)
  expect(v.hint).toMatch(/sail down/i);
  v = p.step(still, 1 / 60);
  v = p.step({ ...still, jump: true }, 1 / 60);
  expect(v.hint).toMatch(/set the sail/i);
});

test("natively, a waypoint set on the big map is shown with the way there and its distance; again on it clears it; reaching it clears it", async () => {
  const { waypointAt, mapWay, hud } = await import("./port");
  const p = createPlayer(0, 0, flat, places);
  const v = p.step(still, 1 / 60); // (wherever you've been put: an earlier test's save may move you)
  const x = Math.round(v.x) + 300, z = Math.round(v.z);
  waypointAt(x, z, 10);
  p.step(still, 1 / 60);
  const w = JSON.parse(mapWay()) as { at: number[] | null; route: number[] };
  expect(w.at).toEqual([x, z]);
  expect(w.route.slice(-2), "the way there ends at it").toEqual([x, z]);
  expect(JSON.parse(hud()).waypoint).toBe("Waypoint 300 m");
  waypointAt(x + 2, z + 1, 10);
  expect(JSON.parse(mapWay()).at, "a second click on it clears it").toBeNull();
  expect(JSON.parse(hud()).waypoint).toBe("");
  waypointAt(Math.round(v.x) + 5, z, 1);
  p.step(still, 1 / 60);
  expect(JSON.parse(mapWay()).at, "standing at it: arrived").toBeNull();
});

test("natively, the big map's road labels are the web map's (roadLabels.ts), for the roads the port holds", async () => {
  const { mapRoadLabels } = await import("./port");
  const labels = JSON.parse(mapRoadLabels(0, 0, 1000, 1000, 7)) as unknown[];
  expect(Array.isArray(labels)).toBe(true);
});

test("natively, the flight between regions is the web game's (crossing.ts): its fade, its scene, its clouds", async () => {
  const { crossingFrame } = await import("./port");
  const { crossingAt, cloudsAt } = await import("../region/crossing");
  const f = JSON.parse(crossingFrame(2.5, 1280, 1)) as { black: number; scene: number; go: boolean; clouds: number[] };
  const want = crossingAt(2.5);
  expect([f.black, f.scene, f.go]).toEqual([want.black, want.scene, want.go]);
  const c = cloudsAt(1, 1, 1280);
  expect(f.clouds.length).toBe(c.length * 4);
  expect(f.clouds[0]).toBeCloseTo(c[0].x, 0);
});
