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

// a smooth, rounded hump 3 m high and 40 m long, its top at z = -60 (no kink anywhere: a real small hill)
const hump = (_x: number, z: number) => (Math.abs(z + 60) < 20 ? 1.5 * (1 + Math.cos((Math.PI * (z + 60)) / 20)) : 0);
const airtime = (speed: number, input = full) => {
  const car = newCar(0, 0, 0);
  car.speed = speed;
  let air = 0;
  for (let i = 0; i < 120 * 8; i++) step(car, input, hump, (c) => (air += c.airborne ? 1 : 0));
  return air / 120;
};

test("fast over a small rounded hill, it's thrown into the air (the ground curves away faster than it falls)", () => {
  expect(airtime(30)).toBeGreaterThan(0.3); // (about 67 mph: v²κ is three times g at the top)
});

test("slowly over the same hill it keeps its wheels on the ground", () => {
  expect(airtime(10, coast)).toBe(0); // (coasting at about 22 mph: v²κ well under g)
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

// --- tyres: grip, understeer, sliding ---
import { GROUND_SURFACE as OFF_ROAD, ROAD_SURFACE as TARMAC } from "./car";

const drive = (car: Car, input: typeof coast, seconds: number, surface = TARMAC, each?: (c: Car) => void) => {
  for (let i = 0; i < seconds * 120; i++) {
    stepCar(car, input, 1 / 120, flat, () => surface);
    each?.(car);
  }
};
const holdSpeed = (v: number) => (c: Car) => {
  c.speed = v; // a cruise control, so corners can be compared at one speed
};
const lateral = (c: Car) => Math.abs((c.speed * c.speed * Math.tan(c.steerAngle)) / 1.9);

test("taking a bend gently, the tyres grip: no sliding", () => {
  const car = newCar(0, 0, 0);
  car.speed = 12;
  let worst = 0;
  drive(car, { throttle: 0, steer: 0.3, handbrake: false }, 3, TARMAC, (c) => {
    holdSpeed(12)(c);
    worst = Math.max(worst, Math.abs(c.slip));
  });
  expect(worst).toBeLessThan(0.6);
});

test("full lock at speed, the front washes wide: it can't corner harder than the tyres allow", () => {
  const car = newCar(0, 0, 0);
  car.speed = 30;
  const h0 = car.heading;
  drive(car, { throttle: 0, steer: 1, handbrake: false }, 1, TARMAC, holdSpeed(30));
  const turned = Math.abs(car.heading - h0);
  // turning at the grip limit, 0.9 g and the tyres' own bite (TYRES), at 30 m/s is about 0.4 rad/s
  expect(turned).toBeLessThan(0.4 * 1.25);
  expect(turned).toBeGreaterThan(0.4 * 0.6);
  void lateral;
});

test("pulling the handbrake in a turn, the back steps out and it slides", () => {
  const plain = newCar(0, 0, 0);
  const yanked = newCar(0, 0, 0);
  plain.speed = yanked.speed = 16;
  drive(plain, { throttle: 0, steer: 1, handbrake: false }, 0.8);
  drive(yanked, { throttle: 0, steer: 1, handbrake: true }, 0.8);
  expect(Math.abs(yanked.heading)).toBeGreaterThan(Math.abs(plain.heading) * 1.1); // (and it stops far sooner)
  let most = 0;
  const y2 = newCar(0, 0, 0);
  y2.speed = 16;
  drive(y2, { throttle: 0, steer: 1, handbrake: true }, 0.8, TARMAC, (c) => (most = Math.max(most, Math.abs(c.slip))));
  expect(most).toBeGreaterThan(2);
});

test("on grass there's far less grip: the same bend at the same speed slides where tarmac holds", () => {
  const road = newCar(0, 0, 0);
  const grass = newCar(0, 0, 0);
  let roadSlip = 0;
  let grassSlip = 0;
  drive(road, { throttle: 0, steer: 0.6, handbrake: false }, 2, TARMAC, (c) => {
    holdSpeed(15)(c);
    roadSlip = Math.max(roadSlip, Math.abs(c.slip));
  });
  drive(grass, { throttle: 0, steer: 0.6, handbrake: false }, 2, OFF_ROAD, (c) => {
    holdSpeed(15)(c);
    grassSlip = Math.max(grassSlip, Math.abs(c.slip));
  });
  expect(grassSlip).toBeGreaterThan(roadSlip + 0.3);
  expect(Math.abs(grass.heading)).toBeLessThan(Math.abs(road.heading));
});

test("straightening up gathers a slide back in", () => {
  const car = newCar(0, 0, 0);
  car.speed = 16;
  drive(car, { throttle: 0, steer: 1, handbrake: true }, 0.8);
  drive(car, { throttle: 0.3, steer: 0, handbrake: false }, 3);
  expect(Math.abs(car.slip)).toBeLessThan(0.2);
});

test("the body leans out of a corner and dips its nose under braking", () => {
  const corner = newCar(0, 0, 0);
  corner.speed = 20;
  drive(corner, { throttle: 0, steer: 0.5, handbrake: false }, 1, TARMAC, holdSpeed(20));
  expect(Math.abs(corner.lean)).toBeGreaterThan(0.02);
  const brake = newCar(0, 0, 0);
  brake.speed = 25;
  drive(brake, { throttle: -1, steer: 0, handbrake: false }, 0.5);
  expect(brake.dive).toBeLessThan(-0.01); // nose down
});

test("a tuned engine pulls harder and goes faster flat out", () => {
  const stock = newCar(0, 0, 0);
  const tuned = newCar(0, 0, 0);
  tuned.tune = 4;
  for (let i = 0; i < 60 * 120; i++) {
    stepCar(stock, { throttle: 1, steer: 0, handbrake: false }, 1 / 60, () => 0);
    stepCar(tuned, { throttle: 1, steer: 0, handbrake: false }, 1 / 60, () => 0);
  }
  expect(tuned.speed).toBeGreaterThan(stock.speed * 1.3);
});

test("putting a car down (a step of no time) leaves every number about it real, so it can be drawn", () => {
  const car = newCar(5, 5, 1);
  stepCar(car, { throttle: 0, steer: 0, handbrake: true }, 0, () => 3);
  stepCar(car, { throttle: 0, steer: 0, handbrake: false }, 1 / 60, () => 3);
  for (const [k, v] of Object.entries(car)) if (typeof v === "number") expect(Number.isFinite(v), k).toBe(true);
});

test("a top speed holds a vehicle to it (a bicycle's legs), however long you pedal", () => {
  const bike = newCar(0, 0, 0);
  bike.tune = 0.25;
  bike.topSpeed = 10;
  run(bike, { ...coast, throttle: 1 }, 3);
  expect(bike.speed).toBeGreaterThan(2); // it gets going
  run(bike, { ...coast, throttle: 1 }, 30);
  expect(bike.speed).toBeLessThanOrEqual(10);
  expect(bike.speed).toBeGreaterThan(9);
});

test("a bicycle (low power) backs up slowly, not at a car's reversing speed", () => {
  const bike = newCar(0, 0, 0);
  bike.tune = 0.5;
  run(bike, { ...coast, throttle: -1 }, 1.5);
  const car = newCar(0, 0, 0);
  run(car, { ...coast, throttle: -1 }, 1.5);
  expect(Math.abs(bike.speed)).toBeLessThan(Math.abs(car.speed) * 0.6);
});

test("however long you hold reverse on a bicycle, it backs up no faster than a walk", () => {
  const bike = newCar(0, 0, 0);
  bike.tune = 0.5;
  run(bike, { ...coast, throttle: -1 }, 5);
  expect(bike.speed).toBeLessThan(0);
  expect(Math.abs(bike.speed)).toBeLessThanOrEqual(1.6);
});

const floorIt = (car: Car, seconds: number, nitro: boolean) => {
  for (let k = 0; k < seconds * 60; k++) stepCar(car, { throttle: 1, steer: 0, handbrake: false, nitro }, 1 / 60, flat);
};

test("nitrous (Shift held): more pull and a higher top speed, from a tank that runs dry and fills again", () => {
  const plain = newCar(0, 0, 0), boosted = newCar(0, 0, 0);
  floorIt(plain, 4, false);
  floorIt(boosted, 4, true);
  expect(boosted.speed, "faster after 4 s on the gas").toBeGreaterThan(plain.speed * 1.15);
  expect(boosted.nitrous, "the tank down").toBeLessThan(0.5);
  floorIt(boosted, 2.1, true);
  expect(boosted.nitrous, "run dry (and only just filling)").toBeLessThan(0.01);
  const atEmpty = boosted.speed;
  // run dry, it waits for a fifth of a tank before it burns again (not a sputter of each drop as it fills)
  let burnt = 0;
  for (let k = 0; k < 120; k++) {
    stepCar(boosted, { throttle: 1, steer: 0, handbrake: false, nitro: true }, 1 / 60, flat);
    if (boosted.boosting) burnt++;
  }
  expect(burnt, "nothing burnt for 2 s after running dry").toBe(0);
  floorIt(boosted, 20, false);
  expect(boosted.nitrous, "filled again").toBe(1);
  expect(atEmpty).toBeGreaterThan(0);
});

test("nitrous only burns with your foot down, and lifts a bicycle's limit too", () => {
  const car = newCar(0, 0, 0);
  for (let k = 0; k < 60; k++) stepCar(car, { throttle: 0, steer: 0, handbrake: false, nitro: true }, 1 / 60, flat);
  expect(car.nitrous ?? 1, "coasting: none burnt").toBe(1);
  const bike = { ...newCar(0, 0, 0), tune: 0.3, topSpeed: 8 };
  floorIt(bike, 10, true);
  expect(bike.speed).toBeGreaterThan(8.5);
});

test("the nitrous gauge on the vehicle line: how full the tank is", async () => {
  const { nitrousText } = await import("./car");
  const same = (s: string) => s;
  expect(nitrousText({}, same)).toBe(" · nitrous 100%");
  expect(nitrousText({ nitrous: 0.42 }, same)).toBe(" · nitrous 42%");
  expect(nitrousText({ nitrous: 0 }, (s) => (s === "nitrous" ? "nitro" : s))).toBe(" · nitro 0%");
});

test("nitrous doesn't burn rolling backwards with your foot on the gas (that's the brake)", () => {
  const car = newCar(0, 0, 0);
  car.speed = -3;
  stepCar(car, { throttle: 1, steer: 0, handbrake: false, nitro: true }, 1 / 60, flat);
  expect(car.boosting).toBe(false);
});

test("the steering answers at once: a quarter of a second of D and it's well into the turn, and as quickly out of it", () => {
  for (const [v, least] of [[8, 0.18], [15, 0.14], [25, 0.08]]) {
    const car = newCar(0, 0, 0);
    car.speed = v;
    drive(car, { throttle: 0, steer: 1, handbrake: false }, 0.25, TARMAC, holdSpeed(v));
    expect(-car.heading, `${v} m/s`).toBeGreaterThan(least);
    drive(car, { throttle: 0, steer: 0, handbrake: false }, 0.2, TARMAC, holdSpeed(v));
    expect(Math.abs(car.steerAngle), `${v} m/s, let go`).toBeLessThan(0.01);
  }
});
