import { expect, test } from "vitest";
import { type Car, newCar, stepCar } from "./car";

const coast = { throttle: 0, steer: 0, handbrake: false };
const flat = (_x: number, _z: number) => 10;
const run = (car: Car, input: typeof coast, seconds: number, ground = flat) => {
  for (let t = 0; t < seconds * 60; t++) stepCar(car, input, 1 / 60, ground);
};

test("a parked car on level ground stays put", () => {
  const car = newCar(5, 7, 0);
  run(car, coast, 2);
  expect([car.x, car.z, car.speed]).toEqual([5, 7, 0]);
  expect(car.y).toBeCloseTo(10);
});

test("throttle pulls away forwards along the heading", () => {
  const car = newCar(0, 0, 0); // heading 0 faces north, -z
  run(car, { ...coast, throttle: 1 }, 3);
  expect(car.speed).toBeGreaterThan(8);
  expect(car.z).toBeLessThan(-10);
  expect(car.x).toBeCloseTo(0);
});

test("speed levels off rather than rising for ever", () => {
  const car = newCar(0, 0, 0);
  run(car, { ...coast, throttle: 1 }, 60);
  const top = car.speed;
  run(car, { ...coast, throttle: 1 }, 5);
  expect(top).toBeGreaterThan(30); // about 70 mph or more
  expect(top).toBeLessThan(42);
  expect(car.speed).toBeCloseTo(top, 0);
});

test("lifting off lets the car coast to a stop", () => {
  const car = newCar(0, 0, 0);
  run(car, { ...coast, throttle: 1 }, 3);
  const before = car.speed;
  run(car, coast, 2);
  expect(car.speed).toBeLessThan(before);
  run(car, coast, 120);
  expect(car.speed).toBe(0);
});

test("pulling back brakes hard, then reverses slowly", () => {
  const car = newCar(0, 0, 0);
  run(car, { ...coast, throttle: 1 }, 3);
  const before = car.speed;
  run(car, { ...coast, throttle: -1 }, 0.5);
  expect(before - car.speed).toBeGreaterThan(3); // far more than coasting loses
  run(car, { ...coast, throttle: -1 }, 20);
  expect(car.speed).toBeLessThan(0);
  expect(car.speed).toBeGreaterThan(-10);
});

test("the handbrake stops the car quickly and holds it", () => {
  const car = newCar(0, 0, 0);
  run(car, { ...coast, throttle: 1 }, 3);
  run(car, { ...coast, handbrake: true }, 3);
  expect(car.speed).toBe(0);
});

test("steering right turns the car clockwise, and only while it moves", () => {
  const still = newCar(0, 0, 0);
  run(still, { ...coast, steer: 1 }, 2);
  expect(still.heading).toBe(0);

  const car = newCar(0, 0, 0);
  run(car, { throttle: 0.5, steer: 1, handbrake: false }, 2);
  expect(car.heading).toBeLessThan(-0.3); // negative yaw is clockwise: north towards east
  expect(car.x).toBeGreaterThan(0.5);
});

test("steering left turns the other way and reversing swaps the turn", () => {
  const left = newCar(0, 0, 0);
  run(left, { throttle: 0.5, steer: -1, handbrake: false }, 2);
  expect(left.heading).toBeGreaterThan(0.3);

  const back = newCar(0, 0, 0);
  run(back, { throttle: -1, steer: 1, handbrake: false }, 3);
  expect(back.speed).toBeLessThan(0);
  expect(back.heading).toBeGreaterThan(0.05);
});

test("steering is gentler at speed", () => {
  const slow = newCar(0, 0, 0);
  slow.speed = 5;
  const fast = newCar(0, 0, 0);
  fast.speed = 30;
  for (const car of [slow, fast]) run(car, { ...coast, steer: 1 }, 0.5);
  // lock reached, compare the wheels' angle
  expect(Math.abs(fast.steerAngle)).toBeLessThan(Math.abs(slow.steerAngle));
});

const hill = (grade: number) => (_x: number, z: number) => 100 - z * grade; // rises to the north

test("the car sits on the ground and tilts with it", () => {
  const car = newCar(0, 0, 0);
  run(car, { ...coast, handbrake: true }, 0.5, hill(0.2));
  expect(car.y).toBeCloseTo(100, 1);
  expect(car.pitch).toBeCloseTo(Math.atan(0.2), 2); // nose up, facing uphill
  expect(car.roll).toBeCloseTo(0, 3);

  const across = newCar(0, 0, -Math.PI / 2); // facing east, hill rising on its left
  run(across, { ...coast, handbrake: true }, 0.5, hill(0.2));
  expect(across.pitch).toBeCloseTo(0, 3);
  expect(Math.abs(across.roll)).toBeCloseTo(Math.atan(0.2), 2);
});

test("an unbraked car rolls back down a steep hill", () => {
  const car = newCar(0, 0, 0);
  run(car, coast, 3, hill(0.3));
  expect(car.speed).toBeLessThan(-1);
  expect(car.z).toBeGreaterThan(1);
});

test("the handbrake holds on a hill", () => {
  const car = newCar(0, 0, 0);
  run(car, { ...coast, handbrake: true }, 3, hill(0.3));
  expect([car.speed, car.z]).toEqual([0, 0]);
});

test("the car climbs Ffordd Pen Llech's gradient, slowly", () => {
  const car = newCar(0, 0, 0);
  run(car, { ...coast, throttle: 1 }, 6, hill(0.37));
  expect(car.speed).toBeGreaterThan(1);
  const flatCar = newCar(0, 0, 0);
  run(flatCar, { ...coast, throttle: 1 }, 6);
  expect(car.speed).toBeLessThan(flatCar.speed * 0.6);
});

test("it does not stall on a gentle hill when coasting to rest", () => {
  const car = newCar(0, 0, 0);
  run(car, coast, 5, hill(0.01)); // too gentle to overcome rolling resistance
  expect(car.speed).toBe(0);
});

// --- grip: roads against open ground, and slopes too steep to climb ---
const ROAD = { grip: 0.9, rolling: 0.25 };
const GRASS = { grip: 0.45, rolling: 1.2 };
const on = (surface: typeof ROAD) => () => surface;
const runOn = (car: Car, input: typeof coast, seconds: number, ground: (x: number, z: number) => number, surface: typeof ROAD) => {
  for (let t = 0; t < seconds * 60; t++) stepCar(car, input, 1 / 60, ground, on(surface));
};

test("the car is slower to pull away and slower flat out on open ground than on a road", () => {
  const road = newCar(0, 0, 0);
  const grass = newCar(0, 0, 0);
  runOn(road, { ...coast, throttle: 1 }, 4, flat, ROAD);
  runOn(grass, { ...coast, throttle: 1 }, 4, flat, GRASS);
  expect(grass.speed).toBeGreaterThan(3);
  expect(grass.speed).toBeLessThan(road.speed * 0.9);
  runOn(road, { ...coast, throttle: 1 }, 60, flat, ROAD);
  runOn(grass, { ...coast, throttle: 1 }, 60, flat, GRASS);
  expect(grass.speed).toBeLessThan(road.speed * 0.9);
});

test("a hill the car climbs on a road defeats it on open ground", () => {
  const road = newCar(0, 0, 0);
  const grass = newCar(0, 0, 0);
  runOn(road, { ...coast, throttle: 1 }, 6, hill(0.37), ROAD);
  runOn(grass, { ...coast, throttle: 1 }, 6, hill(0.37), GRASS);
  expect(road.z).toBeLessThan(-5); // up the hill
  expect(grass.z).toBeGreaterThanOrEqual(0); // no higher than it started
});

test("open ground is still drivable on gentle slopes", () => {
  const grass = newCar(0, 0, 0);
  runOn(grass, { ...coast, throttle: 1 }, 6, hill(0.12), GRASS);
  expect(grass.z).toBeLessThan(-5);
});

test("nothing climbs a cliff", () => {
  for (const surface of [ROAD, GRASS]) {
    const car = newCar(0, 0, 0);
    runOn(car, { ...coast, throttle: 1 }, 5, hill(1.2), surface); // 50 degrees
    expect(car.z).toBeGreaterThanOrEqual(0);
  }
});

test("a run-up does not carry the car far up a cliff", () => {
  const cliff = (_x: number, z: number) => (z < -20 ? (-20 - z) * 3 : 0); // flat, then 72 degrees
  const car = newCar(0, 0, 0);
  car.speed = 30;
  runOn(car, { ...coast, throttle: 1 }, 6, cliff, ROAD);
  expect(car.y).toBeLessThan(15);
});

test("the handbrake cannot hold the car on a slope too steep for its tyres", () => {
  const car = newCar(0, 0, 0);
  runOn(car, { ...coast, handbrake: true }, 3, hill(1.2), ROAD);
  expect(car.z).toBeGreaterThan(1); // it slides back down
});

test("pressing W while rolling backwards brakes, then pulls away up the hill", () => {
  const car = newCar(0, 0, 0);
  car.speed = -3;
  runOn(car, { ...coast, throttle: 1 }, 3, hill(0.2), ROAD);
  expect(car.speed).toBeGreaterThan(1); // it has stopped the roll and is climbing
});

test("a car running away backwards down Pen Llech can be stopped with W", () => {
  const car = newCar(0, 0, 0);
  car.speed = -16;
  runOn(car, { ...coast, throttle: 1 }, 4, hill(0.37), ROAD);
  expect(car.speed).toBeGreaterThan(-0.5);
});

test("W stops a car reversing on the flat about as quickly as S stops one going forwards", () => {
  const back = newCar(0, 0, 0);
  back.speed = -8;
  runOn(back, { ...coast, throttle: 1 }, 1.2, flat, ROAD);
  expect(back.speed).toBeGreaterThanOrEqual(0);
});

test("ground covered along a slope is less on the map than along the level", () => {
  const level = newCar(0, 0, 0);
  const slope = newCar(0, 0, 0);
  level.speed = 10;
  slope.speed = 10;
  stepCar(level, coast, 0.1, flat, on(ROAD));
  stepCar(slope, coast, 0.1, hill(1), on(ROAD)); // 45 degrees
  expect(Math.abs(slope.z)).toBeLessThan(Math.abs(level.z) * 0.8);
});

// --- performance: 90 mph flat out, and a while getting there ---
const MPH = 2.23694;
const timeTo = (mph: number) => {
  const car = newCar(0, 0, 0);
  for (let frame = 1; frame <= 60 * 300; frame++) {
    stepCar(car, { ...coast, throttle: 1 }, 1 / 60, flat);
    if (car.speed * MPH >= mph) return frame / 60;
  }
  return Infinity;
};

test("flat out on a level road the car does 90 mph", () => {
  const car = newCar(0, 0, 0);
  run(car, { ...coast, throttle: 1 }, 180);
  expect(car.speed * MPH).toBeGreaterThan(88);
  expect(car.speed * MPH).toBeLessThan(91);
});

test("it is brisk off the line and still takes a while to build to motorway speeds", () => {
  expect(timeTo(30)).toBeLessThan(4);
  expect(timeTo(60)).toBeGreaterThan(6.5);
  expect(timeTo(60)).toBeLessThan(9.5);
  expect(timeTo(80)).toBeGreaterThan(14);
  expect(timeTo(80)).toBeLessThan(30);
});

test("acceleration tails off as speed rises", () => {
  const gain = (from: number) => {
    const car = newCar(0, 0, 0);
    car.speed = from;
    run(car, { ...coast, throttle: 1 }, 1);
    return car.speed - from;
  };
  expect(gain(5)).toBeGreaterThan(gain(20) * 1.5);
  expect(gain(20)).toBeGreaterThan(gain(35) * 1.5);
});

// --- leaving the ground: cliffs, crests and landings ---
const step = (car: Car, input: typeof coast, ground: (x: number, z: number) => number, each?: (c: Car) => void) => {
  stepCar(car, input, 1 / 120, ground);
  each?.(car);
};
const full = { throttle: 1, steer: 0, handbrake: false };

test("driving off a cliff, the car flies on and falls, rather than sliding down the face", () => {
  // a flat top that ends at z = -40 in a 25 m drop
  const cliff = (_x: number, z: number) => (z > -40 ? 30 : 5);
  const car = newCar(0, 0, 0);
  car.speed = 20;
  let leftAt: { z: number; y: number } | undefined;
  let landedAt: number | undefined;
  for (let i = 0; i < 120 * 6 && landedAt === undefined; i++) {
    step(car, coast, cliff);
    if (car.airborne && !leftAt) leftAt = { z: car.z, y: car.y };
    if (leftAt && !car.airborne) landedAt = car.z;
  }
  expect(leftAt).toBeDefined();
  expect(leftAt!.z).toBeGreaterThan(-42); // off at the edge
  // falling 25 m takes about 2.26 s; at about 20 m/s it carries on 40-odd metres past the edge
  expect(landedAt!).toBeLessThan(-40 - 30);
  expect(car.impact).toBeGreaterThan(15); // a hard landing, for the game to hurt you with
  expect(car.y).toBeCloseTo(5, 1);
});

test("over a sharp crest at speed it leaves the ground for a moment", () => {
  // up a 20% ramp to z = -30, then down a 40% slope
  const crest = (_x: number, z: number) => (z > -30 ? -z * 0.2 : 6 - (-z - 30) * 0.4);
  const car = newCar(0, 0, 0);
  car.speed = 28;
  let air = 0;
  for (let i = 0; i < 120 * 3; i++) step(car, full, crest, (c) => (air += c.airborne ? 1 : 0));
  expect(air).toBeGreaterThan(10);
});

test("on an ordinary hill it stays planted on its wheels", () => {
  const hill = (_x: number, z: number) => z * 0.12; // going north is downhill
  const car = newCar(0, 0, 0);
  car.speed = 25;
  for (let i = 0; i < 120 * 5; i++) {
    step(car, full, hill);
    expect(car.airborne).toBe(false);
  }
});

test("in the air the wheels do nothing: no steering, no throttle", () => {
  const cliff = (_x: number, z: number) => (z > -5 ? 50 : 0);
  const car = newCar(0, 0, 0);
  car.speed = 20;
  for (let i = 0; i < 60 && !car.airborne; i++) step(car, coast, cliff);
  expect(car.airborne).toBe(true);
  const heading = car.heading;
  const speed = car.speed;
  for (let i = 0; i < 30; i++) step(car, { throttle: 1, steer: 1, handbrake: false }, cliff);
  expect(car.heading).toBeCloseTo(heading);
  expect(car.speed).toBeLessThanOrEqual(speed + 1e-9);
});

test("downhill it gathers speed faster than on the flat; uphill slower", () => {
  const down = newCar(0, 0, 0);
  const flatCar = newCar(0, 0, 0);
  const up = newCar(0, 0, Math.PI);
  const slope = (_x: number, z: number) => z * 0.1;
  for (let i = 0; i < 120 * 4; i++) {
    step(down, full, slope);
    step(flatCar, full, flat);
    step(up, full, slope);
  }
  expect(down.speed).toBeGreaterThan(flatCar.speed + 2);
  expect(up.speed).toBeLessThan(flatCar.speed - 2);
});

test("it pulls away briskly: 0 to 60 mph in about eight seconds, and still 90 mph flat out", () => {
  const car = newCar(0, 0, 0);
  let t = 0;
  while (car.speed < 26.8 && t < 20) {
    stepCar(car, full, 1 / 60, flat);
    t += 1 / 60;
  }
  expect(t).toBeGreaterThan(6.5);
  expect(t).toBeLessThan(9.5);
  for (let i = 0; i < 60 * 120; i++) stepCar(car, full, 1 / 60, flat);
  expect(car.speed * 2.237).toBeGreaterThan(85);
  expect(car.speed * 2.237).toBeLessThan(95);
});
