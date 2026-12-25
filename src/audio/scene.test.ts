import { describe, expect, test } from "vitest";
import { SOUNDS, type SoundName, TAKES } from "./catalogue";
import { type SoundWorld, type Voice, createSoundScene } from "./scene";

const HALF = () => 0.5;
/** Stood in a field at ten in the morning, miles from the sea, nothing about. */
const quiet = (over: Partial<SoundWorld> = {}): SoundWorld => ({
  ears: { x: 0, y: 2, z: 0 },
  yaw: 0,
  you: { x: 0, y: 0, z: 0 },
  minutes: 600,
  paused: false,
  indoors: false,
  pub: false,
  foot: { speed: 0, grounded: true, swimming: false, ground: "grass" },
  others: [],
  police: [],
  wanted: 0,
  health: 100,
  down: false,
  cash: 100,
  fires: [],
  rain: 0,
  wind: 0.5,
  lightning: false,
  sea: 0,
  ground: () => 50,
  ...over,
});
const named = (v: Voice[]) => v.map((x) => TAKES[x.take].name);
const of = (v: Voice[], name: SoundName) => v.filter((x) => TAKES[x.take].name === name);
const scene = (o: { max?: number } = {}) => createSoundScene({ rand: HALF, ...o });
const car = (over = {}) => ({ kind: "petrol" as const, x: 0, y: 0, z: -5, speed: 0, throttle: 0, ...over });

describe("where a sound comes from", () => {
  test("louder near to, to the left when it's on the left, gone past where it carries", () => {
    const heard = (x: number, z: number, yaw = 0) => {
      const s = scene();
      s.play("smash", { x, y: 2, z });
      return of(s.step(quiet({ yaw }), 1 / 60), "smash")[0];
    };
    expect(heard(0, -3).gain).toBeGreaterThan(heard(0, -20).gain * 2);
    expect(heard(-10, 0).pan).toBeLessThan(-0.5);
    expect(heard(10, 0).pan).toBeGreaterThan(0.5);
    expect(Math.abs(heard(0, -10).pan)).toBeLessThan(0.05);
    expect(heard(10, 0, Math.PI).pan).toBeLessThan(-0.5); // turned right round, it's on the other side
    expect(heard(0, -500)).toBeUndefined();
  });

  test("walking off, one still playing quietens", () => {
    const s = scene();
    s.play("cheer", { x: 0, y: 2, z: 0 });
    const [near] = of(s.step(quiet(), 1 / 60), "cheer");
    const [far] = of(s.step(quiet({ ears: { x: 0, y: 2, z: 30 } }), 1 / 60), "cheer");
    expect(far.id).toBe(near.id);
    expect(far.gain).toBeLessThan(near.gain / 2);
  });

  test("a far-off bang is heard late, and dull", () => {
    const s = scene();
    s.play("boom", { x: 0, y: 2, z: -686 });
    const [v] = of(s.step(quiet(), 1 / 60), "boom");
    expect(v.delay).toBeCloseTo(2, 1);
    expect(v.cut).toBeLessThan(4000);
  });

  test("the street is muffled from indoors", () => {
    const street = { others: [{ id: 1, kind: "car" as const, x: 0, y: 0, z: -12, speed: 10 }] };
    const out = of(scene().step(quiet(street), 1 / 60), "traffic")[0];
    const inside = of(scene().step(quiet({ ...street, indoors: true }), 1 / 60), "traffic")[0];
    expect(inside.gain).toBeLessThan(out.gain * 0.6);
    expect(inside.cut).toBeLessThan(out.cut / 3);
  });

  test("something coming at you sounds higher than the same thing going away", () => {
    const pass = (from: number, by: number) => {
      const s = scene();
      let v: Voice[] = [];
      for (let k = 0; k < 30; k++) v = s.step(quiet({ others: [{ id: 1, kind: "car", x: 3, y: 0, z: from + (by * k) / 60, speed: 25 }] }), 1 / 60);
      return of(v, "traffic")[0].rate;
    };
    expect(pass(-60, 25)).toBeGreaterThan(pass(20, 25) * 1.08);
  });
});

describe("voices", () => {
  test("a loop keeps its id from frame to frame", () => {
    const s = scene();
    const a = of(s.step(quiet({ rain: 1 }), 1 / 60), "rain")[0];
    const b = of(s.step(quiet({ rain: 1 }), 1 / 60), "rain")[0];
    expect(a.loop).toBe(true);
    expect(b.id).toBe(a.id);
  });

  test("two different things never share an id", () => {
    const s = scene();
    const v = s.step(quiet({ rain: 1, wind: 1, vehicle: car({ speed: 20, throttle: 1 }), others: [1, 2, 3].map((id) => ({ id, kind: "car" as const, x: id * 5, y: 0, z: -9, speed: 9 })) }), 1 / 60);
    expect(new Set(v.map((x) => x.id)).size).toBe(v.length);
  });

  test("no more than the limit, the quietest left out", () => {
    const others = Array.from({ length: 30 }, (_, id) => ({ id, kind: "train" as const, x: 0, y: 0, z: -10 - id * 12, speed: 9 }));
    const all = scene({ max: 64 }).step(quiet({ others, rain: 1 }), 1 / 60);
    const some = scene({ max: 6 }).step(quiet({ others, rain: 1 }), 1 / 60);
    expect(some.length).toBe(6);
    const least = Math.min(...some.map((v) => v.gain));
    expect(all.filter((v) => v.gain > least).length).toBeLessThan(6);
  });

  test("paused, the world's silent, and what was playing isn't started again after", () => {
    const s = scene();
    s.play("cheer", { x: 0, y: 2, z: -4 });
    expect(s.step(quiet({ rain: 1 }), 1 / 60).length).toBeGreaterThan(1);
    expect(s.step(quiet({ rain: 1, paused: true }), 0)).toEqual([]);
    const after = s.step(quiet({ rain: 1 }), 1 / 60);
    expect(named(after)).toContain("rain");
    expect(named(after)).not.toContain("cheer");
  });

  test("the menu's own clicks are heard while it's paused", () => {
    const s = scene();
    s.ui("tick");
    expect(named(s.step(quiet({ paused: true }), 0))).toEqual(["tick"]);
  });

  test("a sound's over when it's over", () => {
    const s = scene();
    s.play("punch");
    expect(named(s.step(quiet(), 1 / 60))).toContain("punch");
    for (let k = 0; k < 300; k++) s.step(quiet(), 1 / 60);
    expect(named(s.step(quiet(), 1 / 60))).not.toContain("punch");
  });

  test("nothing's left over after a load, nor is anything made of what changed by it", () => {
    const s = scene();
    s.play("cheer");
    s.step(quiet({ cash: 5, wanted: 0 }), 1 / 60);
    s.reset();
    const v = named(s.step(quiet({ cash: 900, wanted: 3 }), 1 / 60));
    for (const n of ["cheer", "cash", "star"]) expect(v).not.toContain(n);
  });

  test("every number is one a player can use", () => {
    const s = scene();
    for (let k = 0; k < 200; k++)
      for (const v of s.step(quiet({ rain: 1, vehicle: car({ speed: k / 4, throttle: 1, slip: 5, boosting: true, damage: 60 }), foot: undefined, fires: [{ x: 0, y: 0, z: 0 }] }), 1 / 60)) {
        expect(Object.values(v).every((n) => typeof n === "boolean" || Number.isFinite(n))).toBe(true);
        expect(v.gain).toBeGreaterThan(0);
        expect(v.gain).toBeLessThanOrEqual(1);
        expect(Math.abs(v.pan)).toBeLessThanOrEqual(1);
        expect(v.rate).toBeGreaterThan(0.2);
        expect(v.rate).toBeLessThan(4);
      }
  });
});

describe("on foot", () => {
  const walk = (speed: number, seconds: number, foot = {}) => {
    const s = scene();
    const ids = new Set<number>();
    const names = new Set<SoundName>();
    for (let k = 0; k < seconds * 60; k++)
      for (const v of s.step(quiet({ foot: { speed, grounded: true, swimming: false, ground: "road", ...foot } }), 1 / 60))
        if (TAKES[v.take].name.startsWith("step-") || TAKES[v.take].name === "swim") {
          ids.add(v.id);
          names.add(TAKES[v.take].name);
        }
    return { steps: ids.size, names: [...names] };
  };

  test("a step for each stride, quicker when you run, none standing or in the air", () => {
    expect(walk(1.5, 10).steps).toBeGreaterThan(12);
    expect(walk(1.5, 10).steps).toBeLessThan(26);
    expect(walk(5, 10).steps).toBeGreaterThan(walk(1.5, 10).steps * 1.4);
    expect(walk(0, 5).steps).toBe(0);
    expect(walk(3, 5, { grounded: false }).steps).toBe(0);
  });

  test("they sound of what's underfoot", () => {
    for (const ground of ["road", "grass", "sand", "boards", "water"] as const) expect(walk(1.5, 4, { ground }).names).toEqual([`step-${ground}`]);
    expect(walk(1, 6, { swimming: true }).names).toEqual(["swim"]);
  });

  test("coming down off something, you land: harder from higher", () => {
    const fall = (speed: number) => {
      const s = scene();
      for (let k = 0; k < 30; k++) s.step(quiet({ foot: { speed: 0, grounded: false, swimming: false, ground: "road", falling: speed } }), 1 / 60);
      return of(s.step(quiet({ foot: { speed: 0, grounded: true, swimming: false, ground: "road" } }), 1 / 60), "land")[0];
    };
    expect(fall(9).gain).toBeGreaterThan(fall(4).gain);
  });

  test("into the water with a splash", () => {
    const s = scene();
    s.step(quiet(), 1 / 60);
    expect(named(s.step(quiet({ foot: { speed: 0, grounded: true, swimming: true, ground: "water" } }), 1 / 60))).toContain("splash");
  });

  test("nearly out, your heart's in your ears; well, it isn't", () => {
    const beats = (health: number) => {
      const s = scene();
      const ids = new Set<number>();
      for (let k = 0; k < 300; k++) for (const v of of(s.step(quiet({ health }), 1 / 60), "heartbeat")) ids.add(v.id);
      return ids.size;
    };
    expect(beats(15)).toBeGreaterThan(3);
    expect(beats(80)).toBe(0);
  });
});

describe("driving", () => {
  test("getting in: the door, the engine turning over, then it running; getting out, the door", () => {
    const s = scene();
    s.step(quiet(), 1 / 60);
    const into = named(s.step(quiet({ foot: undefined, vehicle: car() }), 1 / 60));
    expect(into).toContain("car-door");
    expect(into).toContain("ignition");
    for (let k = 0; k < 90; k++) s.step(quiet({ foot: undefined, vehicle: car() }), 1 / 60);
    expect(named(s.step(quiet({ foot: undefined, vehicle: car() }), 1 / 60))).toContain("engine-idle");
    const out = named(s.step(quiet(), 1 / 60));
    expect(out).toContain("car-door");
    expect(out).not.toContain("engine-idle");
  });

  test("flat out: revs, tyres and the wind; standing, neither tyres nor wind", () => {
    const at = (speed: number, throttle: number) => {
      const s = scene();
      let v: Voice[] = [];
      for (let k = 0; k < 240; k++) v = s.step(quiet({ foot: undefined, vehicle: car({ speed, throttle }) }), 1 / 60);
      return named(v);
    };
    expect(at(32, 1)).toEqual(expect.arrayContaining(["engine-high", "tyres", "rush"]));
    expect(at(0, 0)).not.toContain("tyres");
    expect(at(0, 0)).not.toContain("rush");
  });

  test("a slide squeals on tarmac and scrabbles off it; none in the air", () => {
    const slide = (over: object) => named(scene().step(quiet({ foot: undefined, vehicle: car({ speed: 15, slip: 5, ...over }) }), 1 / 60));
    expect(slide({ road: true })).toContain("skid");
    expect(slide({ road: false })).not.toContain("skid");
    expect(slide({ road: false })).toContain("gravel");
    expect(slide({ road: true, airborne: true })).not.toContain("skid");
    expect(slide({ road: false }).filter((n) => n === "gravel").length).toBe(1);
  });

  test("a wreck's engine is dead, and so is a bicycle's", () => {
    const engines = (v: object) => {
      const s = scene();
      let out: Voice[] = [];
      for (let k = 0; k < 90; k++) out = s.step(quiet({ foot: undefined, vehicle: car(v) }), 1 / 60);
      return named(out).filter((n) => n.startsWith("engine") || n === "moto");
    };
    expect(engines({ damage: 100 })).toEqual([]);
    expect(engines({ kind: "none", speed: 5 })).toEqual([]);
    expect(engines({ kind: "bike", speed: 5 })).toContain("moto");
  });

  test("rain drums on the roof", () => {
    const v = named(scene().step(quiet({ foot: undefined, rain: 1, vehicle: car() }), 1 / 60));
    expect(v).toContain("rain-roof");
  });

  test("aircraft and boats each have an engine of their own", () => {
    const engine = (kind: "prop" | "jet" | "rotor" | "outboard") => {
      const s = scene();
      let v: Voice[] = [];
      for (let k = 0; k < 120; k++) v = s.step(quiet({ foot: undefined, vehicle: car({ kind, speed: 8, throttle: 1 }) }), 1 / 60);
      return named(v);
    };
    expect(engine("prop")).toContain("prop");
    expect(engine("jet")).toContain("jet");
    expect(engine("rotor")).toContain("rotor");
    expect(engine("outboard")).toEqual(expect.arrayContaining(["moto", "wash"]));
  });
});

describe("the place", () => {
  /** The gain of `name` once it's settled. */
  const settled = (w: Partial<SoundWorld>, name: SoundName, frames = 600) => {
    const s = scene();
    let v: Voice[] = [];
    for (let k = 0; k < frames; k++) v = s.step(quiet(w), 1 / 60);
    return of(v, name)[0]?.gain ?? 0;
  };

  test("the sea's heard by the shore, louder nearer, not inland", () => {
    const shore = (at: number) => (_x: number, z: number) => (z < -at ? -5 : 4);
    expect(settled({ ground: shore(20) }, "sea")).toBeGreaterThan(settled({ ground: shore(250) }, "sea"));
    expect(settled({ ground: shore(250) }, "sea")).toBeGreaterThan(0);
    expect(settled({}, "sea")).toBe(0);
    // it breaks on the shore: out in the open there's only the lap of it
    const open = settled({ ground: () => -9 }, "sea");
    expect(open).toBeGreaterThan(0);
    expect(open).toBeLessThan(settled({ ground: shore(20) }, "sea") / 2);
  });

  test("rain by how hard it's raining, the wind up in a storm and on the tops", () => {
    expect(settled({ rain: 1 }, "rain")).toBeGreaterThan(settled({ rain: 0.4 }, "rain"));
    expect(settled({ rain: 1 }, "wind")).toBeGreaterThan(settled({}, "wind"));
    expect(settled({ ears: { x: 0, y: 900, z: 0 }, you: { x: 0, y: 898, z: 0 } }, "wind")).toBeGreaterThan(settled({}, "wind"));
  });

  const heardOver = (w: Partial<SoundWorld>, seconds = 120) => {
    const s = createSoundScene({ rand: mulberry(3) });
    const names = new Set<SoundName>();
    for (let k = 0; k < seconds * 20; k++) for (const n of named(s.step(quiet(w), 1 / 20))) names.add(n);
    return names;
  };
  test("birds by day, owls by night, neither in the rain; gulls by the sea; sheep where there are sheep", () => {
    expect(heardOver({})).toContain("bird");
    expect(heardOver({})).not.toContain("owl");
    expect(heardOver({ minutes: 60 })).toContain("owl");
    expect(heardOver({ minutes: 60 })).not.toContain("bird");
    expect(heardOver({ rain: 1 })).not.toContain("bird");
    expect(heardOver({ ground: (_x, z) => (z < -60 ? -5 : 4) })).toContain("gull");
    expect(heardOver({})).not.toContain("gull");
    // out at sea there's no tree for a robin or an owl
    expect(heardOver({ ground: () => -9 })).not.toContain("bird");
    expect(heardOver({ ground: () => -9, minutes: 60 })).not.toContain("owl");
    expect(heardOver({ sheep: [{ x: 20, z: 5 }] })).toContain("sheep");
    expect(heardOver({})).not.toContain("sheep");
  });

  test("lightning, then the thunder", () => {
    const s = scene();
    s.step(quiet(), 1 / 60);
    const [v] = of(s.step(quiet({ lightning: true }), 1 / 60), "thunder");
    expect(v.delay).toBeGreaterThan(0.3);
  });

  test("a pub's hubbub inside, and not in a house", () => {
    expect(named(scene().step(quiet({ indoors: true, pub: true }), 1 / 60))).toContain("babble");
    expect(named(scene().step(quiet({ indoors: true }), 1 / 60))).not.toContain("babble");
  });
});

describe("trouble", () => {
  test("a star gained, money gained, going down: each has its sound, once", () => {
    const change = (a: Partial<SoundWorld>, b: Partial<SoundWorld>, name: SoundName) => {
      const s = scene();
      s.step(quiet(a), 1 / 60);
      const ids = new Set<number>();
      for (let k = 0; k < 60; k++) for (const v of of(s.step(quiet(b), 1 / 60), name)) ids.add(v.id);
      return ids.size;
    };
    expect(change({ wanted: 0 }, { wanted: 1 }, "star")).toBe(1);
    expect(change({ wanted: 2 }, { wanted: 1 }, "star")).toBe(0);
    expect(change({ cash: 10 }, { cash: 60 }, "cash")).toBe(1);
    expect(change({ cash: 10 }, { cash: 10 }, "cash")).toBe(0);
    expect(change({ down: false }, { down: true, health: 0 }, "wasted")).toBe(1);
    expect(change({ health: 90 }, { health: 60 }, "hurt")).toBe(1);
  });

  test("a siren from two stars, from where the police are", () => {
    const at = (wanted: number) => {
      const s = scene();
      let v: Voice[] = [];
      for (let k = 0; k < 120; k++) v = s.step(quiet({ wanted, police: [{ x: 50, y: 0, z: 0 }] }), 1 / 60);
      return of(v, "siren")[0];
    };
    expect(at(1)).toBeUndefined();
    expect(at(3).pan).toBeGreaterThan(0.3);
  });

  test("every sound in the list is one the scene can place", () => {
    for (const { name } of TAKES) {
      if ("loop" in SOUNDS[name]) continue;
      const s = scene();
      s.play(name, { x: 0, y: 2, z: -2 });
      expect(named(s.step(quiet(), 1 / 60))).toContain(name);
    }
  });
});

function mulberry(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
