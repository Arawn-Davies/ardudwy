import * as THREE from "three";
import { expect, test } from "vitest";
import { CAR_LENGTH, buildTrainCar, createTrainService } from "./trainService";
import { alongAfter, servicesFor } from "./timetable";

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
