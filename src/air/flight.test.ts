import { expect, test } from "vitest";
import { AIRCRAFT } from "./types";
import { type Aircraft, attitude, chaseUp, newAircraft, nozzlesDown, stepAircraft, toggleGear, toggleVtol } from "./flight";

const flat = () => 0;
const idle = { throttle: 0, pitch: 0, roll: 0, yaw: 0 };
const run = (a: Aircraft, input: typeof idle, seconds: number, ground: (x: number, z: number) => number = flat) => {
  const events: string[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    const e = stepAircraft(a, input, 1 / 60, ground);
    if (e) events.push(e);
  }
  return events;
};

test("parked, with the engine idle, it stays put on the ground", () => {
  const a = newAircraft(0, 0, 0, flat);
  run(a, idle, 5);
  expect(a.speed).toBeCloseTo(0, 3);
  expect(a.grounded).toBe(true);
});

test("full throttle rolls it down the runway, and pulling back past flying speed takes off", () => {
  const a = newAircraft(0, 0, 0, flat);
  run(a, { ...idle, throttle: 1 }, 3);
  expect(a.throttle).toBeCloseTo(1, 2);
  // pull back to lift off, then let go: it settles into its climb (held back, it would loop: nothing stops it now)
  const events = run(a, { ...idle, pitch: 0.6 }, 4);
  events.push(...run(a, idle, 16));
  expect(events).toContain("takeoff");
  expect(a.grounded).toBe(false);
  expect(a.y).toBeGreaterThan(10);
  expect(a.z).toBeLessThan(-100); // north, the way it faced
});

test("banking turns it", () => {
  const a = newAircraft(0, 200, 0, flat);
  Object.assign(a, { grounded: false, speed: 45, throttle: 0.7 });
  run(a, { ...idle, roll: 1 }, 1.5);
  const before = a.heading;
  run(a, idle, 3);
  expect(Math.abs(a.heading - before)).toBeGreaterThan(0.2);
});

test("too slow, it stalls and sinks", () => {
  const a = newAircraft(0, 300, 0, flat);
  Object.assign(a, { grounded: false, speed: 15, throttle: 0 });
  const y0 = a.y;
  run(a, idle, 3);
  expect(a.y).toBeLessThan(y0 - 15);
});

test("a gentle touchdown lands; diving into the ground crashes", () => {
  const soft = newAircraft(0, 1.4, 0, flat); // in the flare, just off the runway
  Object.assign(soft, { grounded: false, speed: 30, throttle: 0.3, pitch: -0.04 });
  expect(run(soft, idle, 4)).toContain("landed");
  expect(soft.grounded).toBe(true);

  const hard = newAircraft(0, 60, 0, flat);
  Object.assign(hard, { grounded: false, speed: 55, throttle: 1, pitch: -0.7 });
  expect(run(hard, { ...idle, pitch: -1 }, 5)).toContain("crash"); // stick held forward, into the ground
  expect(hard.wrecked).toBe(true);
});

test("hitting a hillside crashes too", () => {
  const hill = (_x: number, z: number) => (z < -150 ? 400 : 0);
  const a = newAircraft(0, 60, 0, flat);
  Object.assign(a, { grounded: false, speed: 50, throttle: 0.8 });
  expect(run(a, idle, 8, hill)).toContain("crash");
});

test("let go of the stick and the nose settles back towards level", () => {
  const a = newAircraft(0, 500, 0, flat);
  Object.assign(a, { grounded: false, speed: 45, throttle: 0.7, pitch: 0.5 });
  run(a, idle, 8);
  expect(Math.abs(a.pitch)).toBeLessThan(0.15);
});

test("on the ground, D steers right and A left, as they bank in the air", () => {
  const a = newAircraft(0, 0, 0, flat);
  Object.assign(a, { speed: 12, throttle: 0.3 });
  run(a, { ...idle, roll: 1 }, 2); // D
  expect(a.heading).toBeLessThan(0); // turned right (heading: positive is left)
  const b = newAircraft(0, 0, 0, flat);
  Object.assign(b, { speed: 12, throttle: 0.3 });
  run(b, { ...idle, roll: -1 }, 2); // A
  expect(b.heading).toBeGreaterThan(0);
});

const KNOTS = 1 / 0.5144;

test("the jets top out at about 440 knots in level flight; the light aircraft at about 140", () => {
  for (const [kind, knots] of [["twinjet", 440], ["trijet", 440], ["light", 140]] as const) {
    const a = newAircraft(0, 3000, 0, flat, 0, kind);
    Object.assign(a, { grounded: false, speed: 100, throttle: 1, pitch: 0 });
    // held level: pitch input cancels the trim's climb each step
    for (let t = 0; t < 400; t += 1 / 30) {
      stepAircraft(a, { throttle: 1, pitch: 0, roll: 0, yaw: 0 }, 1 / 30, flat);
      a.pitch = 0;
      a.y = 3000;
    }
    expect(a.speed * KNOTS).toBeGreaterThan(knots * 0.97);
    expect(a.speed * KNOTS).toBeLessThan(knots * 1.01);
  }
});

test("a jet needs its speed, and the runway, to lift off: it does within Llanbedr's 2.3 km", () => {
  for (const kind of ["twinjet", "trijet"] as const) {
    const a = newAircraft(0, 0, 0, flat, 0, kind);
    let rolled = 0;
    for (let t = 0; t < 120 && a.grounded; t += 1 / 60) {
      const z0 = a.z;
      stepAircraft(a, { throttle: 1, pitch: a.speed > 60 ? 1 : 0, roll: 0, yaw: 0 }, 1 / 60, flat);
      rolled += Math.abs(a.z - z0);
    }
    expect(a.grounded).toBe(false);
    expect(rolled).toBeGreaterThan(700);
    expect(rolled).toBeLessThan(2279);
  }
});

test("on the ground, holding S with the throttle closed brakes", () => {
  const coast = newAircraft(0, 0, 0, flat, 0, "twinjet");
  const brake = newAircraft(0, 0, 0, flat, 0, "twinjet");
  coast.speed = brake.speed = 60;
  run(coast, idle, 5);
  run(brake, { ...idle, throttle: -1 }, 5);
  expect(brake.speed).toBeLessThan(coast.speed - 10);
});

test("flying level into a steep hillside is a crash at any frame rate, not a landing", () => {
  for (const dt of [1 / 120, 1 / 60, 1 / 30]) {
    // ground rising at 45 degrees ahead (north is -z): height = distance north of z = 0
    const hill = (_x: number, z: number) => Math.max(0, -z);
    const a = newAircraft(0, 20, 60, hill, 0, "light");
    a.grounded = false;
    a.speed = 60;
    a.y = 20;
    let ev: string | undefined;
    for (let k = 0; k < 5 / dt && !ev; k++) ev = stepAircraft(a, { throttle: 1, pitch: 0, roll: 0, yaw: 0 }, dt, hill);
    expect(ev).toBe("crash");
  }
});

test("on the ground, stopped with the throttle closed, holding it back backs the aircraft up; letting go stops it", () => {
  for (const kind of ["light", "twinjet", "trijet"] as const) {
    const a = newAircraft(0, 0, 0, () => 0, 0, kind);
    for (let i = 0; i < 100; i++) stepAircraft(a, { throttle: -1, pitch: 0, roll: 0, yaw: 0 }, 0.05, () => 0); // 5 s held
    expect(a.speed).toBeLessThan(0);
    expect(a.speed).toBeGreaterThanOrEqual(-3);
    expect(a.z).toBeGreaterThan(3); // backwards: heading 0 faces -z
    expect(a.grounded).toBe(true);
    for (let i = 0; i < 60; i++) stepAircraft(a, { throttle: 0, pitch: 0, roll: 0, yaw: 0 }, 0.05, () => 0);
    expect(a.speed).toBe(0);
  }
});

test("backing up and steering turns it the way a car reversing does", () => {
  const a = newAircraft(0, 0, 0, () => 0, 0, "twinjet");
  for (let i = 0; i < 200; i++) stepAircraft(a, { throttle: -1, pitch: 0, roll: 0, yaw: 1 }, 0.05, () => 0);
  expect(a.heading).toBeLessThan(0); // (yaw left forwards turns left, positive; backing, the other way)
});

test("indestructible (God Mode): diving into the ground, it bumps down on its wheels and isn't wrecked", () => {
  const hard = newAircraft(0, 60, 0, flat);
  Object.assign(hard, { grounded: false, speed: 55, throttle: 1, pitch: -0.7, unbreakable: true });
  const events = run(hard, { ...idle, pitch: -1 }, 5);
  expect(events).not.toContain("crash");
  expect(hard.wrecked).toBe(false);
  expect(hard.grounded).toBe(true);
  expect(hard.y).toBeGreaterThanOrEqual(0);
});

test("flown into a building: wrecked; slow on the ground, or indestructible, stopped against it instead", async () => {
  const { meetObstacles } = await import("./flight");
  const out = { x: 5, z: -3 };
  const fast = newAircraft(0, 10, 0, flat);
  Object.assign(fast, { grounded: false, speed: 60 });
  expect(meetObstacles(fast, undefined, out, false)).toBe("crash");
  expect(fast.wrecked).toBe(true);
  const taxiing = newAircraft(0, 0, 0, flat);
  taxiing.speed = 5;
  expect(meetObstacles(taxiing, undefined, out, false)).toBeUndefined();
  expect([taxiing.x, taxiing.z, taxiing.speed, taxiing.wrecked]).toEqual([5, -3, 0, false]);
  const god = newAircraft(0, 10, 0, flat);
  Object.assign(god, { grounded: false, speed: 60, unbreakable: true });
  expect(meetObstacles(god, undefined, out, false)).toBeUndefined();
  expect([god.x, god.z, god.speed, god.wrecked]).toEqual([5, -3, 0, false]);
});

test("touching down on water is ditching (wrecked), unless indestructible", async () => {
  const { meetObstacles } = await import("./flight");
  const a = newAircraft(0, 0, 0, flat);
  expect(meetObstacles(a, "landed", undefined, true)).toBe("crash");
  expect(a.wrecked).toBe(true);
  const god = newAircraft(0, 0, 0, flat);
  god.unbreakable = true;
  expect(meetObstacles(god, "landed", undefined, true)).toBe("landed");
  expect(god.wrecked).toBe(false);
  const dry = newAircraft(0, 0, 0, flat);
  expect(meetObstacles(dry, "landed", undefined, false)).toBe("landed");
});

test("nitrous in the air (Shift held): more thrust, so faster, from the same tank as a car's", () => {
  const plain = newAircraft(0, 300, 0, flat), boosted = newAircraft(0, 300, 0, flat);
  for (const a of [plain, boosted]) Object.assign(a, { grounded: false, speed: 50, throttle: 1 });
  run(plain, { ...idle, throttle: 1 }, 4);
  run(boosted, { ...idle, throttle: 1, nitro: true } as typeof idle, 4);
  expect(boosted.speed).toBeGreaterThan(plain.speed + 5);
  expect(boosted.nitrous).toBeLessThan(0.5);
});

test("rolling off the runway into the water ditches it too (indestructible, it floats)", async () => {
  const { meetObstacles } = await import("./flight");
  const a = newAircraft(0, 0, 0, flat);
  a.speed = 8;
  expect(meetObstacles(a, undefined, undefined, true)).toBe("crash");
  expect(a.wrecked).toBe(true);
  const god = newAircraft(0, 0, 0, flat);
  god.unbreakable = true;
  expect(meetObstacles(god, undefined, undefined, true)).toBeUndefined();
  const flying = newAircraft(0, 100, 0, flat);
  Object.assign(flying, { grounded: false, speed: 60 });
  expect(meetObstacles(flying, undefined, undefined, true), "(over the water in the air: flying)").toBeUndefined();
});


// --- aerobatics: nothing stops it going all the way round ---
const aloft = () => {
  const a = newAircraft(0, 1000, 0, flat);
  a.grounded = false;
  a.speed = 60;
  a.throttle = 1;
  return a;
};

test("held back on the stick at speed it loops: up through the vertical, over the top upside down, and round", () => {
  const a = aloft();
  let up = 0, inverted = 0;
  for (let i = 0; i < 60 * 12; i++) {
    stepAircraft(a, { throttle: 1, pitch: 1, roll: 0, yaw: 0 }, 1 / 60, flat);
    const at = attitude(a);
    up = Math.max(up, at.forward.y);
    inverted = Math.min(inverted, at.up.y);
  }
  expect(up).toBeGreaterThan(0.95);
  expect(inverted).toBeLessThan(-0.9);
  expect(a.wrecked).toBe(false);
});

test("held over on the stick it rolls right round, through upside down, and back the right way up", () => {
  const a = aloft();
  let inverted = 0;
  for (let i = 0; i < 60 * 3; i++) {
    stepAircraft(a, { throttle: 1, pitch: 0, roll: 1, yaw: 0 }, 1 / 60, flat);
    inverted = Math.min(inverted, attitude(a).up.y);
  }
  expect(inverted).toBeLessThan(-0.9);
  for (let i = 0; i < 60 * 1.5; i++) stepAircraft(a, { throttle: 1, pitch: 0, roll: 1, yaw: 0 }, 1 / 60, flat);
  expect(attitude(a).up.y).toBeGreaterThan(0.5);
});

test("upside down, hands off, it stays upside down (only a plane about level rights itself)", () => {
  const a = aloft();
  for (let i = 0; i < 60 * 2.25; i++) stepAircraft(a, { throttle: 1, pitch: 0, roll: 1, yaw: 0 }, 1 / 60, flat); // (half a roll at 1.4 rad/s)
  expect(attitude(a).up.y).toBeLessThan(-0.5);
  for (let i = 0; i < 60; i++) stepAircraft(a, { throttle: 1, pitch: 0, roll: 0, yaw: 0 }, 1 / 60, flat);
  expect(attitude(a).up.y).toBeLessThan(-0.5);
});

test("the chase camera's up is never along the nose, even pointing straight up in a loop", () => {
  const a = aloft();
  for (let i = 0; i < 60 * 12; i++) {
    stepAircraft(a, { throttle: 1, pitch: 1, roll: 0, yaw: 0 }, 1 / 60, flat);
    const along = Math.abs(chaseUp(a).dot(attitude(a).forward));
    expect(along).toBeLessThan(0.9);
  }
});

test("flying level, the chase camera's up is the sky's, banked a quarter as far as the aircraft", () => {
  const a = aloft();
  expect(chaseUp(a).y).toBeCloseTo(1, 5);
});

// --- the fast jets: a swept-wing fighter, and a jump jet that lifts straight up and hovers ---
test("the fighter is far quicker than an airliner, and rolls far faster than the light aircraft", () => {
  const f = newAircraft(0, 0, 0, flat, 0, "fighter");
  const events = run(f, { ...idle, throttle: 1 }, 6);
  events.push(...run(f, { ...idle, pitch: 0.3 }, 1)); // (a brief pull: held, it would loop)
  events.push(...run(f, idle, 40));
  expect(events).toContain("takeoff");
  expect(f.wrecked).toBe(false);
  expect(f.speed * 1.944).toBeGreaterThan(500); // knots: an airliner tops out about 440
  const light = aloft(), fast = aloft();
  Object.assign(fast, { kind: "fighter", speed: 150 });
  for (let i = 0; i < 30; i++) {
    stepAircraft(light, { throttle: 1, pitch: 0, roll: 1, yaw: 0 }, 1 / 60, flat);
    stepAircraft(fast, { throttle: 1, pitch: 0, roll: 1, yaw: 0 }, 1 / 60, flat);
  }
  expect(Math.abs(fast.roll)).toBeGreaterThan(2 * Math.abs(light.roll));
});

test("the jump jet lifts straight off from a standstill on full throttle, and hovers on part throttle", () => {
  const j = newAircraft(0, 0, 0, flat, 0, "jumpjet");
  const events = run(j, { ...idle, throttle: 1 }, 4);
  expect(events).toContain("takeoff");
  expect(j.y).toBeGreaterThan(8);
  expect(Math.hypot(j.x, j.z)).toBeLessThan(60); // (up, not along a runway)
  // throttle back to the hover: it holds its height
  run(j, { ...idle, throttle: -1 }, 0.2);
  for (let k = 0; k < 600 && Math.abs(j.climb) > 0.3; k++) run(j, { ...idle, throttle: j.climb > 0 ? -0.3 : 0.3 }, 1 / 60);
  const h = j.y;
  run(j, idle, 2);
  expect(Math.abs(j.y - h)).toBeLessThan(3);
  expect(j.wrecked).toBe(false);
});

test("the jump jet comes down gently and lands, throttled back in the hover", () => {
  const j = newAircraft(0, 0, 0, flat, 0, "jumpjet");
  run(j, { ...idle, throttle: 1 }, 3);
  const events: string[] = [];
  for (let k = 0; k < 60 * 40 && !events.includes("landed") && !j.wrecked; k++) {
    // hold a gentle descent: throttle up when sinking faster than 2 m/s, down when not
    events.push(...run(j, { ...idle, throttle: j.climb < -2 ? 1 : -1 }, 1 / 60));
  }
  expect(events).toContain("landed");
  expect(j.wrecked).toBe(false);
});

test("an ordinary aircraft at a standstill doesn't lift off however hard the throttle", () => {
  const a = newAircraft(0, 0, 0, flat);
  const events = run(a, { ...idle, throttle: 1 }, 2);
  expect(events).not.toContain("takeoff");
});

test("a jump jet's nozzles are down in hover mode (once it opens up off the ground) and aft in jet mode; other aircraft have none", () => {
  const j = newAircraft(0, 0, 0, flat, 0, "jumpjet");
  expect(nozzlesDown(j)).toBe(0); // (taxiing)
  run(j, { ...idle, throttle: 1 }, 3);
  expect(nozzlesDown(j)).toBe(1);
  Object.assign(j, { speed: 120 });
  expect(nozzlesDown(j)).toBe(1); // (still the hover: modes, not speed, turn them)
  toggleVtol(j);
  expect(nozzlesDown(j)).toBe(0);
  expect(nozzlesDown(aloft())).toBe(0);
});

// --- landing gear and the jump jet's two modes ---
test("the gear comes up in the air (less drag), not on the ground, and never on the light aircraft", () => {
  const j = aloft();
  expect(toggleGear(j)).toBe("fixed");
  const f = newAircraft(0, 0, 0, flat, 0, "fighter");
  expect(toggleGear(f)).toBe("grounded");
  expect(f.gearUp).toBeFalsy();
  Object.assign(f, { grounded: false, y: 1000, speed: 200, throttle: 1 });
  expect(toggleGear(f)).toBe("up");
  expect(f.gearUp).toBe(true);
  const clean = { ...f, q: undefined }, dirty = { ...f, q: undefined, gearUp: false };
  for (let i = 0; i < 60; i++) {
    stepAircraft(clean, idle, 1 / 60, flat);
    stepAircraft(dirty, idle, 1 / 60, flat);
  }
  expect(clean.speed).toBeGreaterThan(dirty.speed);
  expect(toggleGear(f)).toBe("down");
  expect(f.gearUp).toBe(false);
});

test("touching down with the gear up is a belly landing: a crash, unless it's indestructible", () => {
  const f = newAircraft(0, 0, 0, flat, 0, "fighter");
  Object.assign(f, { grounded: false, y: 3, speed: 70, throttle: 0, gearUp: true });
  const events = run(f, { ...idle, pitch: -0.2 }, 5);
  expect(events).toContain("crash");
  const g = newAircraft(0, 0, 0, flat, 0, "fighter");
  Object.assign(g, { grounded: false, y: 3, speed: 70, throttle: 0, gearUp: true, unbreakable: true });
  run(g, { ...idle, pitch: -0.2 }, 5);
  expect(g.wrecked).toBe(false);
});

test("the jump jet switches between hover and jet modes; other aircraft have none", () => {
  const j = newAircraft(0, 0, 0, flat, 0, "jumpjet");
  expect(j.vtol ?? "hover").toBe("hover");
  expect(toggleVtol(j)).toBe("jet");
  expect(j.vtol).toBe("jet");
  expect(toggleVtol(j)).toBe("hover");
  expect(toggleVtol(aloft())).toBeUndefined();
});

test("in jet mode the jump jet can't lift off from a standstill: it needs a runway, like the fighter", () => {
  const j = newAircraft(0, 0, 0, flat, 0, "jumpjet");
  toggleVtol(j);
  expect(run(j, { ...idle, throttle: 1 }, 2)).not.toContain("takeoff");
  expect(nozzlesDown(j)).toBe(0);
});

test("in hover mode it stays put hands off, however fast it was going: it hangs there like a helicopter", () => {
  const j = newAircraft(0, 0, 0, flat, 0, "jumpjet");
  Object.assign(j, { grounded: false, y: 100, speed: 120, throttle: 0.7 });
  expect(nozzlesDown(j)).toBe(1);
  run(j, idle, 20);
  expect(j.speed).toBeLessThan(5);
  expect(j.wrecked).toBe(false);
  expect(j.y).toBeGreaterThan(40);
});

test("in hover mode the stick tips it but never past half a radian: no flips in the hover", () => {
  const j = newAircraft(0, 0, 0, flat, 0, "jumpjet");
  Object.assign(j, { grounded: false, y: 200, speed: 0, throttle: 0.7 });
  run(j, { ...idle, roll: 1, pitch: -1 }, 3);
  expect(Math.abs(j.roll)).toBeLessThanOrEqual(0.51);
  expect(Math.abs(j.pitch)).toBeLessThanOrEqual(0.51);
  expect(j.speed).toBeGreaterThan(5); // (tipped nose down: it moves off)
});

test("switched to jet mode at speed it flies on as a jet; switched slow, it drops", () => {
  const j = newAircraft(0, 0, 0, flat, 0, "jumpjet");
  Object.assign(j, { grounded: false, y: 300, speed: 150, throttle: 1, vtol: "jet" });
  run(j, idle, 5);
  expect(j.speed).toBeGreaterThan(120);
  const s = newAircraft(0, 0, 0, flat, 0, "jumpjet");
  Object.assign(s, { grounded: false, y: 300, speed: 0, throttle: 0.7, vtol: "jet" });
  run(s, idle, 3);
  expect(s.y).toBeLessThan(280);
});

test("switched to jet mode in the hover, it goes on into forward flight: the nozzles swing aft as it gathers speed", () => {
  const j = newAircraft(0, 0, 0, flat, 0, "jumpjet");
  Object.assign(j, { grounded: false, y: 15, speed: 0, throttle: 1, jetborne: 0 });
  expect(toggleVtol(j)).toBe("jet");
  expect(nozzlesDown(j)).toBeGreaterThan(0.5); // (still mostly down at a standstill)
  let lowest = j.y;
  const events: string[] = [];
  for (let k = 0; k < 20 * 60; k++) {
    const e = stepAircraft(j, { ...idle, throttle: 1 }, 1 / 60, flat);
    if (e) events.push(e);
    lowest = Math.min(lowest, j.y);
  }
  expect(events).not.toContain("crash");
  expect(j.wrecked).toBe(false);
  expect(lowest).toBeGreaterThan(8); // (never dropped onto the ground)
  expect(j.speed).toBeGreaterThan(AIRCRAFT.jumpjet.liftOff); // (flying on its wings)
  expect(nozzlesDown(j)).toBe(0); // (fully aft: a jet now, that stalls if slow)
});

test("God Mode's vehicle power drives aircraft too: more thrust, a higher top speed", () => {
  const plain = aloft(), strong = { ...aloft(), power: 3 };
  for (let i = 0; i < 60 * 30; i++) {
    stepAircraft(plain, { throttle: 1, pitch: 0, roll: 0, yaw: 0 }, 1 / 60, flat);
    stepAircraft(strong, { throttle: 1, pitch: 0, roll: 0, yaw: 0 }, 1 / 60, flat);
  }
  expect(strong.speed).toBeGreaterThan(plain.speed * 1.4);
});
