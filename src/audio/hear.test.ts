import { describe, expect, test } from "vitest";
import { newCar } from "../player/car";
import { newAircraft } from "../air/flight";
import { newBoat } from "../boats/boat";
import { type SoundName, TAKES } from "./catalogue";
import { type HearState, createHearing } from "./hear";
import type { Voice } from "./scene";

const state = (over: Partial<HearState> = {}): HearState => ({
  camera: { x: 0, y: 2, z: 4 },
  look: { x: 0, z: -1 },
  you: { x: 0, y: 0, z: 0 },
  mode: "walk",
  minutes: 600,
  paused: false,
  volume: 1,
  ambience: 1,
  grounded: true,
  swimming: false,
  canopy: false,
  jetpack: 0,
  carried: false,
  sea: -50,
  ground: () => 0,
  road: () => false,
  wanted: 0,
  health: 100,
  down: false,
  cash: 0,
  police: [],
  fires: [],
  rain: 0,
  storm: false,
  lightning: false,
  ...over,
});
const named = (v: Voice[]): SoundName[] => v.map((x) => TAKES[x.take].name);
const hearing = () => createHearing({ rand: () => 0.5 });
const settle = (over: Partial<HearState>, frames = 90) => {
  const h = hearing();
  let v: Voice[] = [];
  for (let k = 0; k < frames; k++) v = h.step(state(over), 1 / 60);
  return v;
};

describe("what the game tells the sounds", () => {
  test("walking: steps of what's under you", () => {
    const steps = (over: Partial<HearState>) => {
      const h = hearing(), names = new Set<SoundName>();
      for (let k = 0; k < 180; k++) for (const n of named(h.step(state({ you: { x: 0, y: over.you?.y ?? 0, z: -k * 0.03 }, ...over, ...(over.you ? { you: { ...over.you, z: -k * 0.03 } } : {}) }), 1 / 60))) if (n.startsWith("step")) names.add(n);
      return [...names];
    };
    expect(steps({})).toEqual(["step-grass"]);
    expect(steps({ road: () => true })).toEqual(["step-road"]);
    expect(steps({ indoors: {} })).toEqual(["step-boards"]);
    expect(steps({ sea: -1.5 })).toEqual(["step-sand"]);
    expect(steps({ water: () => 0.4 })).toEqual(["step-water"]);
  });

  test("put somewhere else, you haven't run there", () => {
    const h = hearing();
    h.step(state(), 1 / 60);
    expect(named(h.step(state({ you: { x: 900, y: 40, z: 0 }, camera: { x: 900, y: 42, z: 4 } }), 1 / 60)).filter((n) => /step|land|rush/.test(n))).toEqual([]);
  });

  test("getting out of your car, a step to the side: the door's heard", () => {
    const h = hearing(), car = newCar(0, 0, 0);
    h.step(state({ mode: "drive", car, drive: { throttle: 0, handbrake: false } }), 1 / 60);
    for (let k = 0; k < 200; k++) h.step(state({ mode: "drive", car, drive: { throttle: 0, handbrake: false } }), 1 / 60);
    expect(named(h.step(state({ car, you: { x: 2.5, y: 0, z: 0 } }), 1 / 60))).toContain("car-door");
  });

  test("a fast jet isn't put somewhere else each frame", () => {
    const h = hearing(), at = (k: number) => ({ ...newAircraft(0, 0, 0, () => 0, 0, "fighter"), grounded: false, z: -k * 15, throttle: 1 });
    const ids = new Set<number>();
    for (let k = 0; k < 20; k++) for (const v of h.step(state({ mode: "pilot", plane: at(k), you: at(k), camera: { x: 0, y: 5, z: 20 - k * 15 } }), 1 / 20)) if (TAKES[v.take].name === "jet") ids.add(v.id);
    expect(ids.size).toBe(1);
  });

  test("your car's engine; a motorbike's; none on a bicycle, nor from a car you're not in", () => {
    const car = { ...newCar(0, 0, 0), speed: 9 };
    const driving = { mode: "drive" as const, car, drive: { throttle: 1, handbrake: false } };
    expect(named(settle(driving)).some((n) => n.startsWith("engine"))).toBe(true);
    expect(named(settle({ ...driving, cycling: { motor: true } }))).toContain("moto");
    expect(named(settle({ ...driving, cycling: {} })).filter((n) => n.startsWith("engine") || n === "moto")).toEqual([]);
    expect(named(settle({ car })).filter((n) => n.startsWith("engine"))).toEqual([]);
  });

  test("a light aircraft has a propeller and the rest jets; a motor boat an outboard, a yacht under sail only the water", () => {
    const flying = (kind: "light" | "fighter") => named(settle({ mode: "pilot", plane: { ...newAircraft(0, 0, 0, () => 0, 0, kind), throttle: 1 } }));
    expect(flying("light")).toContain("prop");
    expect(flying("fighter")).toContain("jet");
    const boat = (kind: "motor" | "yacht" | "rowing") => named(settle({ boat: { ...newBoat(kind, 0, 0, 0), speed: 4 }, boatThrottle: 1, carried: true }));
    expect(boat("motor")).toEqual(expect.arrayContaining(["moto", "wash"]));
    expect(boat("yacht")).not.toContain("moto");
    expect(boat("rowing")).toContain("wash");
  });

  test("the traffic, a train, a bus and an aircraft going over", () => {
    const names = named(
      settle({
        traffic: { vehicles: [{ speed: 12 }, { speed: 0 }], poses: [{ x: 5, z: -9 }, { x: -5, z: -9 }] },
        trains: [{ of: {}, x: 9, y: 0, z: 9, speed: 15 }],
        buses: [{ of: {}, x: -9, y: 0, z: 9, speed: 8 }],
        flights: [{ kind: "light", x: 0, y: 200, z: 0, speed: 50, phase: "fly" }],
      }),
    );
    for (const n of ["traffic", "engine-idle", "train", "diesel", "prop"] as const) expect(names).toContain(n);
  });

  test("the same car keeps its voice when another's taken out of the list before it", () => {
    const h = hearing(), a = { speed: 12 }, b = { speed: 12 };
    const first = h.step(state({ traffic: { vehicles: [a, b], poses: [{ x: 5, z: -9 }, { x: -5, z: -9 }] } }), 1 / 60).filter((v) => TAKES[v.take].name === "traffic");
    const then = h.step(state({ traffic: { vehicles: [b], poses: [{ x: -5, z: -9 }] } }), 1 / 60).filter((v) => TAKES[v.take].name === "traffic");
    expect(then.length).toBe(1);
    expect(then[0].id).toBe(first.find((v) => v.pan < 0)!.id);
  });

  test("a big smash crashes, a small one bumps, a touch is nothing", () => {
    const hit = (speed: number) => {
      const h = hearing();
      h.knock(speed, { x: 0, y: 0, z: 0 });
      return named(h.step(state(), 1 / 60)).filter((n) => n === "crash" || n === "bump");
    };
    expect(hit(20)).toEqual(["crash"]);
    expect(hit(4)).toEqual(["bump"]);
    expect(hit(0.5)).toEqual([]);
  });

  test("the volume and the ambience turn it down, all the way to nothing", () => {
    const gain = (over: Partial<HearState>, name: SoundName) => settle({ rain: 1, traffic: { vehicles: [{ speed: 12 }], poses: [{ x: 5, z: -9 }] }, ...over }).find((v) => TAKES[v.take].name === name)?.gain ?? 0;
    expect(gain({ volume: 0.5 }, "traffic")).toBeCloseTo(gain({}, "traffic") / 2, 2);
    expect(gain({ ambience: 0 }, "rain")).toBe(0);
    expect(gain({ ambience: 0 }, "traffic")).toBeGreaterThan(0);
    expect(settle({ rain: 1, volume: 0 })).toEqual([]);
  });

  test("a thunderstorm rumbles on without a flash being seen", () => {
    const h = createHearing({ rand: Math.random });
    let heard = false;
    for (let k = 0; k < 60 * 60 && !heard; k++) heard = named(h.step(state({ storm: true, rain: 1 }), 1 / 20)).includes("thunder");
    expect(heard).toBe(true);
  });
});

test("a fighter with a failed engine retains wind noise without jet thrust", () => {
  const plane = { ...newAircraft(0, 80, 0, () => 0, 0, "fighter"), grounded: false, speed: 120, throttle: 1, failed: 1 };
  const sounds = named(settle({ mode: "pilot", plane }));
  expect(sounds).not.toContain("jet");
  expect(sounds).toContain("rush");
});

test("engine and effects sliders mix independently of rain and master volume", () => {
  const plane = { ...newAircraft(0, 80, 0, () => 0, 0, "fighter"), grounded: false, speed: 120, throttle: 1 };
  const mix = (engines: number, effects: number) => settle({ mode: "pilot", plane, rain: 1, engines, effects });
  const gain = (voices: Voice[], name: SoundName) => voices.find(v => TAKES[v.take].name === name)?.gain ?? 0;
  const full = mix(1, 1), quiet = mix(0.25, 0.5);
  for (const name of ["jet", "rush", "rain"] as const) expect(gain(full, name)).toBeGreaterThan(0);
  expect(gain(quiet, "jet")).toBeCloseTo(gain(full, "jet") / 4);
  expect(gain(quiet, "rush")).toBeCloseTo(gain(full, "rush") / 2);
  expect(gain(quiet, "rain")).toBeCloseTo(gain(full, "rain"));
});
