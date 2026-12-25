import * as THREE from "three";
import { expect, test } from "vitest";
import { CAR_LENGTH, JUMP_AFTER, buildTrainCar, createTrainService } from "./trainService";
import { alongAfter, servicesFor } from "./timetable";
import { type Train, parseRailway, trackAt } from "./railway";
import { SIGHT, SIGHT_EDGE, sightWindow } from "./signalling";
import { SEAT_HEIGHT, seatsIn } from "./carriage";

const rail = {
  points: [0, 0, 10000, 0],
  at: [0, 10000],
  length: 10000,
  stations: [
    { name: "South", x: 0, z: 0, along: 0 },
    { name: "Middle", x: 5000, z: 0, along: 5000 },
    { name: "North", x: 10000, z: 0, along: 10000 },
  ],
  platforms: [], platformWidths: [],
  crossings: [],
  loops: [],
  sidings: [],
};

test("a train the timetable has stood at a station when the game begins is stopped there, boardable", () => {
  const day = 3;
  const svc = servicesFor(day, rail).find((s) => !s.replaced && s.dir === 1)!;
  // the first moment it's at Middle by the timetable
  let at = -1;
  for (let m = 0; m < 600 && at < 0; m += 0.05) if (Math.abs(alongAfter(svc, rail, m * 2) - 5000) < 1) at = m;
  expect(at).toBeGreaterThan(0);
  const service = createTrainService(rail, () => 0, () => {});
  service.dispatch(day, svc.depart + svc.delay + at);
  const t = service.trains.find((x) => Math.abs(x.t.along - 5000) < 1)?.t;
  expect(t?.at).toBe("Middle");
  expect(t?.waiting).toBeGreaterThan(0);
});

test("one placed between stations is already running, not starting from rest", () => {
  const day = 3;
  const svc = servicesFor(day, rail).find((s) => !s.replaced && s.dir === 1)!;
  const service = createTrainService(rail, () => 0, () => {});
  service.dispatch(day, svc.depart + svc.delay + 1);
  const t = service.trains[0]?.t;
  expect(t && !t.at && t.speed > 10).toBe(true);
});

test("you can board from anywhere beside a carriage, the station's own spot too, not just near its middle", async () => {
  const { besideCar } = await import("./trainService");
  const car = { x: 0, z: 0, heading: 0 }; // facing -z, 23 m long
  expect(besideCar(car, 3, -11)).toBe(true); // by its front end, on the platform side
  expect(besideCar(car, 1.5, 0)).toBe(true);
  expect(besideCar(car, 9, 0)).toBe(false); // across the way
  expect(besideCar(car, 0, -16)).toBe(false); // past its end
});

test("a train placed just short of a station is slow enough to stop at it, not run through", async () => {
  const { stepTrain } = await import("./railway");
  const day = 3;
  const svc = servicesFor(day, rail).find((s) => !s.replaced && s.dir === 1)!;
  // the moment it's 50 m short of Middle by the timetable
  let at = -1;
  for (let m = 0; m < 600 && at < 0; m += 0.01) if (Math.abs(alongAfter(svc, rail, m * 2) - 4950) < 2) at = m;
  const service = createTrainService(rail, () => 0, () => {});
  service.dispatch(day, svc.depart + svc.delay + at);
  const t = service.trains[0].t;
  let arrived = "";
  for (let k = 0; k < 600 && !arrived; k++) arrived = stepTrain(t, rail, 0.1)?.arrived ?? "";
  expect(arrived).toBe("Middle");
});

test("every train's carriages are the same two shapes: made once, not again for each train sent out", () => {
  for (const front of [true, false]) {
    const [a, b] = [buildTrainCar(front), buildTrainCar(front)];
    expect(a).not.toBe(b); // (each its own place on the line)
    const parts = (g: THREE.Group) => { const out: THREE.Mesh[] = []; g.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh); }); return out; };
    expect(parts(a).length).toBeGreaterThan(10);
    parts(a).forEach((m, k) => expect(m.geometry).toBe(parts(b)[k].geometry));
  }
});

test("a carriage is modelled: a curved roof, bogies on wheels, doors, its lit windows; the front one's nose, screen and lights", () => {
  for (const front of [false, true]) {
    const car = buildTrainCar(front);
    let wheels = 0;
    car.traverse((o) => o.name === "wheel" && wheels++);
    expect(wheels).toBe(8);
    for (const name of ["trainWindows", "doors", "bogies"]) expect(car.getObjectByName(name), name).toBeDefined();
    if (front) for (const name of ["cabScreen", "headlights"]) expect(car.getObjectByName(name), name).toBeDefined();
    const box = new THREE.Box3().setFromObject(car);
    expect(box.min.y).toBeCloseTo(0, 1);
    expect(box.getSize(new THREE.Vector3()).z).toBeLessThanOrEqual(CAR_LENGTH + 0.01);
  }
});

test("the front car's nose is at its front, ahead of the body, and its lit windows don't light the cab", () => {
  const car = buildTrainCar(true);
  const nose = car.getObjectByName("nose")!;
  const box = new THREE.Box3().setFromObject(nose);
  expect(box.min.z, "out at the front").toBeLessThan(-(CAR_LENGTH / 2) + 0.4);
  const windows = car.getObjectByName("trainWindows") as THREE.Mesh, screen = car.getObjectByName("cabScreen") as THREE.Mesh;
  expect(windows.material).not.toBe(screen.material);
});

// a line running north with a loop 3.4 m to its east (along 100 to 300) and a station inside it
const looped = parseRailway({
  line: [0, 0, 0, -2000],
  stations: [{ name: "South", x: -5, z: -10 }, { name: "Loop", x: -6, z: -200 }, { name: "North", x: -5, z: -1990 }],
  loops: [{ points: [0, -100, 3.4, -120, 3.4, -280, 0, -300], ref: "Down Loop" }],
});

test("in a loop, each direction's train is drawn on its own road, 3.4 m apart", () => {
  const service = createTrainService(looped, () => 0, () => {});
  service.dispatch(3, 60 * 12); // (whatever's due: then two placed by hand)
  service.trains.length = 0;
  const car = () => buildTrainCar(false);
  service.trains.push({ t: { along: 200, dir: 1, speed: 0, waiting: 0, waited: 0 }, cars: [car(), car()], order: 0 }, { t: { along: 200, dir: -1, speed: 0, waiting: 0, waited: 0 }, cars: [car(), car()], order: 0 });
  const a = service.pose(0, 0), b = service.pose(1, 0);
  // (the front cars: 11.5 m either side of 200, so compare each with its own road's point there)
  const up = service.pose(0, 1), down = service.pose(1, 1);
  expect(Math.abs(Math.abs(a.x - b.x) - 3.4)).toBeLessThan(0.3);
  expect(Math.abs(Math.abs(up.x - down.x) - 3.4)).toBeLessThan(0.3);
});

test("a train stopping at a station inside a loop stands on its own road there", () => {
  const service = createTrainService(looped, () => 0, () => {});
  service.trains.length = 0;
  const dir = looped.loops[0].left; // (the direction whose left the loop is on: it takes the loop road)
  service.trains.push({ t: { along: dir === 1 ? 20 : 1900, dir, speed: 0, waiting: 0, waited: 0 }, cars: [buildTrainCar(true), buildTrainCar(false)], order: 0 });
  for (let i = 0; i < 20000 && !service.trains[0].t.at; i++) service.step(0.1, false);
  expect(service.trains[0].t.at).toBe("Loop");
  const p = service.pose(0, 0);
  expect(p.x).toBeGreaterThan(2.5); // (on the loop road, east of the line)
});

// --- the signals, given where you are (signalling.ts) ---
const realRail = Object.values(import.meta.glob("../../public/regions/gogledd-cymru/railway.json", { eager: true, import: "default" }))[0];

/** Oncoming pairs both in sight on single track, no loop between them: what must never be seen. */
const conflicts = (r: ReturnType<typeof parseRailway>, s: ReturnType<typeof createTrainService>, window: [number, number] | undefined) => {
  if (!window) return [];
  const live = s.trains.filter((x) => !x.done).map((x) => x.t);
  const bad: [number, number][] = [];
  for (const a of live) for (const b of live) {
    if (a.dir !== 1 || b.dir !== -1) continue;
    const lo = Math.min(a.along, b.along), hi = Math.max(a.along, b.along);
    const inSight = (v: number) => v >= window[0] && v <= window[1];
    if (!inSight(a.along) || !inSight(b.along) || r.loops.some((l) => l.to >= lo && l.from <= hi)) continue;
    if (a.along < b.along || hi - lo < 2 * CAR_LENGTH) bad.push([a.along, b.along]);
  }
  return bad;
};

test.skipIf(!realRail)("dispatch doesn't put a train where it would meet an oncoming one in sight", () => {
  const r = parseRailway(realRail);
  const harlech = r.stations.find((s) => s.name === "Harlech")!;
  for (const minutes of [8 * 60, 11 * 60 + 30, 14 * 60, 17 * 60 + 15]) {
    const s = createTrainService(r, () => 0, () => {});
    s.dispatch(3, minutes, harlech);
    const live = s.trains.filter((x) => !x.done).map((x) => x.t);
    const window = sightWindow(r, harlech)!;
    for (const a of live) for (const b of live) {
      if (a.dir !== 1 || b.dir !== -1 || a.along > b.along) continue;
      const inSight = (v: number) => v >= window[0] && v <= window[1];
      const between = r.loops.some((l) => l.to >= a.along && l.from <= b.along);
      expect(between || !(Math.max(a.along, b.along) >= window[0] && Math.min(a.along, b.along) <= window[1]) || !(inSight(a.along) || inSight(b.along)), `${minutes}: ${a.along} / ${b.along}`).toBe(true);
    }
  }
});

test.skipIf(!realRail)("a whole day on the real line: never seen meeting outside a loop, nobody stuck", () => {
  const r = parseRailway(realRail);
  const harlech = r.stations.find((s) => s.name === "Harlech")!, llanbedr = r.stations.find((s) => s.name.startsWith("Llanbedr"))!;
  const views: [string, (s: ReturnType<typeof createTrainService>, secs: number) => { x: number; z: number } | undefined][] = [
    ["at Harlech", () => harlech],
    ["at Llanbedr", () => llanbedr],
    ["along the line at 30 m/s", (_, secs) => {
      const span = 2 * r.length, d = (secs * 30) % span;
      const p = trackAt(r, d < r.length ? d : span - d);
      return { x: p.x + 20, z: p.z };
    }],
    ["riding the first train", (s) => (s.trains[0] && !s.trains[0].done ? s.pose(0, 0) : harlech)],
  ];
  for (const [name, viewer] of views) {
    const s = createTrainService(r, () => 0, () => {});
    const dt = 0.25, start = 6 * 60, end = 22 * 60;
    const stood = new Map<Train, number>();
    let worst = 0, lastMinute = -1;
    const ran = new Set<string>();
    for (let secs = 0; start + secs / 2 < end; secs += dt) {
      const minutes = start + secs / 2;
      const v = viewer(s, secs);
      if (Math.floor(minutes) !== lastMinute) {
        lastMinute = Math.floor(minutes);
        s.dispatch(3, minutes, v);
      }
      s.step(dt, false, name.startsWith("riding") ? (k) => k === 0 : () => false, v);
      for (const tr of s.trains) {
        if (tr.service && !tr.done) ran.add(`${tr.t.dir} ${tr.service}`);
        const standing = !tr.done && tr.t.speed === 0 && tr.t.waiting <= 0 && !tr.t.at;
        const was = standing ? (stood.get(tr.t) ?? 0) + dt : 0;
        stood.set(tr.t, was);
        worst = Math.max(worst, was);
      }
      expect(conflicts(r, s, sightWindow(r, v)), `${name} at ${Math.floor(minutes / 60)}:${String(Math.floor(minutes % 60)).padStart(2, "0")}`).toEqual([]);
    }
    expect(worst, name).toBeLessThan(20 * 60);
    expect([...ran].filter((x) => x.startsWith("1 ")).length, name).toBeGreaterThanOrEqual(12);
    expect([...ran].filter((x) => x.startsWith("-1 ")).length, name).toBeGreaterThanOrEqual(12);
  }
}, 120_000);

test("a train held out of sight long enough goes on past what you can see, out of sight the far side", () => {
  // a straight 20 km line, one loop; you stand at 10 km: the window is 8..12 km
  const line = parseRailway({
    line: [0, 0, 0, 20000],
    stations: [{ name: "S", x: 5, z: 100 }, { name: "N", x: 5, z: 19900 }],
    loops: [{ points: [0, 15000, 3.4, 15020, 3.4, 15380, 0, 15400], ref: "Up Loop" }],
  });
  const s = createTrainService(line, () => 0, () => {});
  s.trains.length = 0;
  const car = () => buildTrainCar(false);
  // an up train in sight at 9 km, and a down train out of sight at 13 km heading at it: the down one's held
  s.trains.push({ t: { along: 9000, dir: 1, speed: 0, waiting: 0, waited: 0 }, cars: [car(), car()], order: 0 });
  s.trains.push({ t: { along: 13000, dir: -1, speed: 0, waiting: 0, waited: 0 }, cars: [car(), car()], order: 60 });
  const viewer = { x: 0, z: 10000 };
  s.step(1, false, () => false, viewer);
  const at = s.trains[1].t.along;
  for (let i = 0; i < JUMP_AFTER / 2; i++) s.step(1, false, () => false, viewer);
  expect(s.trains[1].t.along).toBe(at); // (held: halfway to the jump, still standing)
  for (let i = 0; i < JUMP_AFTER / 2 + 10; i++) s.step(1, false, () => false, viewer);
  expect(s.trains[1].t.along).toBeLessThanOrEqual(8000 - 100 + 1); // (gone on, out of sight past the window)
  expect(s.trains[1].done).toBeFalsy();
});

test("a held train jumped past the line's end has finished its run", () => {
  const line = parseRailway({ line: [0, 0, 0, 5000], stations: [{ name: "S", x: 5, z: 100 }, { name: "N", x: 5, z: 4900 }] });
  const s = createTrainService(line, () => 0, () => {});
  s.trains.length = 0;
  const car = () => buildTrainCar(false);
  // (the up train from near the start, so it is still in sight, holding the other, for the whole wait)
  s.trains.push({ t: { along: 300, dir: 1, speed: 0, waiting: 0, waited: 0 }, cars: [car(), car()], order: 0 });
  s.trains.push({ t: { along: 4900, dir: -1, speed: 0, waiting: 0, waited: 0 }, cars: [car(), car()], order: 60 });
  const viewer = { x: 0, z: 1500 }; // (window 0..3500: the down train, out of sight, can only go on past 0)
  for (let i = 0; i < JUMP_AFTER + 10; i++) s.step(1, false, () => false, viewer);
  expect(s.trains[1].done).toBe(true);
});

test("trains going on past out of sight land a following gap apart, not bunched at the edge", () => {
  const line = parseRailway({
    line: [0, 0, 0, 30000],
    stations: [{ name: "S", x: 5, z: 100 }, { name: "N", x: 5, z: 29900 }],
  });
  const s = createTrainService(line, () => 0, () => {});
  s.trains.length = 0;
  const car = () => buildTrainCar(false);
  // you at 10 km (sight 8..12 km); an up train in sight; three more held behind it, out of sight
  s.trains.push({ t: { along: 9000, dir: 1, speed: 0, waiting: 0, waited: 0 }, cars: [car(), car()], order: 0 });
  for (const a of [7900, 7200, 6500]) s.trains.push({ t: { along: a, dir: 1, speed: 0, waiting: 0, waited: 0 }, cars: [car(), car()], order: a });
  for (let i = 0; i < JUMP_AFTER + 140; i++) s.step(1, false, () => false, { x: 0, z: 10000 });
  const gone = s.trains.slice(1).map((x) => x.t.along).filter((a) => a > 12000).sort((a, b) => a - b);
  expect(gone.length).toBeGreaterThan(0);
  for (let i = 1; i < gone.length; i++) expect(gone[i] - gone[i - 1]).toBeGreaterThanOrEqual(600 - 1);
});

test.skipIf(!realRail)("standing at Harlech all day you see trains both ways, and two crossing in the loop", () => {
  const r = parseRailway(realRail);
  const v = r.stations.find((s) => s.name === "Harlech")!;
  const w = sightWindow(r, v)!;
  const L = r.loops.find((l) => l.from <= v.along && l.to >= v.along)!;
  const s = createTrainService(r, () => 0, () => {});
  const seen = { up: new Set<string>(), down: new Set<string>() };
  let crossings = 0, both = false, last = -1;
  for (let secs = 0; 360 + secs / 2 < 22 * 60; secs += 0.25) {
    const m = 360 + secs / 2;
    if (Math.floor(m) !== last) { last = Math.floor(m); s.dispatch(3, m, v); }
    s.step(0.25, false, () => false, v);
    const live = s.trains.filter((x) => !x.done);
    for (const x of live) if (x.t.along >= w[0] && x.t.along <= w[1]) (x.t.dir > 0 ? seen.up : seen.down).add(String(x.service ?? x.order));
    const now = live.some((x) => x.t.dir > 0 && x.t.along > L.from && x.t.along < L.to) && live.some((x) => x.t.dir < 0 && x.t.along > L.from && x.t.along < L.to);
    if (now && !both) crossings++;
    both = now;
  }
  expect(seen.up.size).toBeGreaterThanOrEqual(4);
  expect(seen.down.size).toBeGreaterThanOrEqual(4);
  expect(crossings).toBeGreaterThanOrEqual(1);
});

test("a carriage is hollow: from a seat you see out through the window band, not into the body", () => {
  const car = buildTrainCar(false);
  car.updateMatrixWorld(true);
  const lit = new THREE.Raycaster();
  for (const seat of seatsIn(false).filter((s) => Math.abs(s.x) > 0.9)) {
    // (from a window seat at a sitter's camera height, straight out of the side)
    lit.set(new THREE.Vector3(seat.x, SEAT_HEIGHT + 1.2, seat.z), new THREE.Vector3(Math.sign(seat.x), 0, 0));
    const hit = lit.intersectObject(car, true)[0];
    expect(hit.object.name).toBe("trainWindowsInside"); // (the glass's inside face: see-through, never lit)
    const m = (hit.object as THREE.Mesh).material as THREE.MeshStandardMaterial;
    expect(m.transparent).toBe(true);
    expect(m.opacity).toBeLessThan(0.6);
    expect(m.emissive.getHex()).toBe(0);
    // from outside, looking in at the same seat, it's the lit band you see
    lit.set(new THREE.Vector3(seat.x + Math.sign(seat.x) * 3, SEAT_HEIGHT + 1.2, seat.z), new THREE.Vector3(-Math.sign(seat.x), 0, 0));
    expect(lit.intersectObject(car, true)[0].object.name).toBe("trainWindows");
  }
  // and nothing across the aisle at that height: no slab through the middle of the car
  lit.set(new THREE.Vector3(0, SEAT_HEIGHT + 1.2, 0), new THREE.Vector3(0, -1, 0));
  expect(lit.intersectObject(car, true)[0]?.object.name).toBe("carFloor");
});

test("inside: seats, racks and ceiling lights, one mesh each, and the lights come on with the street lamps", () => {
  const car = buildTrainCar(false);
  for (const n of ["seats", "racks", "ceilingLights"]) expect(car.getObjectByName(n)).toBeInstanceOf(THREE.Mesh);
  const day = 3;
  const svc = servicesFor(day, rail).find((s) => !s.replaced && s.dir === 1)!;
  const service = createTrainService(rail, () => 0, () => {});
  service.dispatch(day, svc.depart + svc.delay + 1);
  const cars = service.trains[0].cars;
  const lit = () => cars.map((c) => ((c.getObjectByName("ceilingLights") as THREE.Mesh).material as THREE.MeshStandardMaterial).emissive.getHex() !== 0);
  service.step(0.1, false, () => true);
  expect(lit()).toEqual([false, false]);
  service.step(0.1, true, () => true);
  expect(lit()).toEqual([true, true]);
  service.step(0.1, false, () => true);
  expect(lit()).toEqual([false, false]);
});

test("boarding, you're in the car you were beside: the front one by the front, the back one by the back", async () => {
  const { carBeside } = await import("./trainService");
  const cars = [{ x: 0, z: -11.5, heading: 0 }, { x: 0, z: 11.5, heading: 0 }]; // (front car ahead, at -z)
  expect(carBeside(cars, 2.5, -14)).toBe(0);
  expect(carBeside(cars, 2.5, 15)).toBe(1);
  expect(carBeside(cars, 2.5, 0.5)).toBe(1); // (at the join: the nearer middle)
  expect(carBeside(cars, 30, 0)).toBe(-1);
});

test.skipIf(!realRail)("the line the game runs (trimmed to the built world) runs on out of sight past its end stations, as the pipeline cut it", async () => {
  const { RUN_ON, trimRailway } = await import("./railway");
  const r = parseRailway(realRail);
  const t = trimRailway(r, () => true);
  // (the pipeline's RUN_ON, 3 km: past SIGHT and its edge, so trains come and go unseen; and the whole day's
  // signalling above holds on the line the game runs, not just the one in the file)
  expect(RUN_ON).toBeGreaterThan(SIGHT + SIGHT_EDGE);
  expect(t.length).toBeGreaterThan(r.length - 1);
});
