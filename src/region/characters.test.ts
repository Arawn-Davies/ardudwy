import { expect, test } from "vitest";
import { dewi as DEWI } from "../../regions/gogledd-cymru/content/dewi";
import type { Actor } from "../npc/behaviour";
import { mapMarkers } from "../ui/mapMarkers";
import { characterAttacks, makeCharacter, steerCharacter } from "./characters";
import type { Character } from "./api";

// Dewi, Gogledd Cymru's: the character the engine was first written for
const makeDewi = (from: Actor, graph?: Parameters<typeof makeCharacter>[2]) => makeCharacter(DEWI, from, graph);
const talkToDewi = (rand: () => number) => DEWI.talk(rand);
const dewiAttacks = (p: Actor, at: { x: number; z: number; heading: number }) => characterAttacks(DEWI, p, at);

const someone = (): Actor => ({ from: 0, to: 1, t: 0.5, speed: 1.2, seed: 5, health: 100 });

test("Dewi is twice the size of anyone else and runs", () => {
  const d = makeDewi(someone());
  expect(d.scale).toBe(DEWI.scale);
  expect(DEWI.scale).toBe(2);
  expect(d.speed).toBeGreaterThan(3);
});

test("talking to Dewi: below one half a gift of two bags, otherwise he goes for you", () => {
  const gift = talkToDewi(() => 0.2);
  expect(gift.kind).toBe("gift");
  if (gift.kind === "gift") expect(gift.count).toBe(2);
  expect(talkToDewi(() => 0.7).kind).toBe("attack");
});

test("over many talks it's about even odds", () => {
  let seed = 1;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  let gifts = 0;
  for (let i = 0; i < 2000; i++) if (talkToDewi(rand).kind === "gift") gifts++;
  expect(gifts / 2000).toBeGreaterThan(0.45);
  expect(gifts / 2000).toBeLessThan(0.55);
});

test("when he attacks he's angry and off the path, coming for you", () => {
  const d = makeDewi(someone());
  dewiAttacks(d, { x: 3, z: 4, heading: 0 });
  expect(d.mood).toBe("fight");
  expect(d.free).toEqual({ x: 3, z: 4, heading: 0 });
  expect(d.moodLeft).toBeGreaterThan(0);
});

test("he's on the maps as a big labelled footprint", () => {
  const m = mapMarkers({ named: [{ at: { x: 10, z: 20 }, name: DEWI.name, colour: DEWI.map.colour }] });
  expect(m).toEqual([{ x: 10, z: 20, colour: "#8a5228", size: 6, shape: "footprint", label: "Dewi" }]);
});

test("talking to Dewi in the street: a gift goes in your stash, or he comes for you (no conversation either way)", async () => {
  const { buildWalkGraph } = await import("../npc/pedestrians");
  const { startStreetTalk } = await import("../game/talk");
  const { newHabit, SUBSTANCE_IDS } = await import("../items/substances");
  const g = buildWalkGraph([{ id: "1:0", kind: "footway", width: 1, points: [0, 0, 0, -100] }]);
  const make = (roll: number) => {
    const dewi = makeDewi({ from: g.find(0, 0)!, to: g.find(0, -100)!, t: 0, speed: 1.2, seed: 5, health: 100 });
    const said: string[] = [];
    const habit = newHabit();
    const d = {
      people: [dewi], graph: g, dealers: new Set<number>(), corners: new Map(), wallet: { cash: 0 }, habit,
      combat: { offend() {}, view: () => ({ wanted: 0 }) }, say: (t: string) => said.push(t),
      mind: () => ({ drunk: 0, on: [] }), now: () => 0, books: new Map(), named: new Map([[0, DEWI]]), rand: () => roll,
    };
    return { out: startStreetTalk(d, 0, 0), dewi, said, habit };
  };
  const good = make(0.1);
  expect(good.out).toBeUndefined();
  expect(SUBSTANCE_IDS.reduce((n, id) => n + good.habit.stash[id], 0)).toBe(2);
  expect(good.dewi.mood).toBeUndefined();
  expect(good.said[0]).toMatch(/Dewi grins/);
  const bad = make(0.9);
  expect(bad.out).toBeUndefined();
  expect(bad.dewi.mood).toBe("fight");
  expect(bad.said[0]).toMatch(/coming for you/);
});

test("someone with a home keeps mostly to it, however far off they start", async () => {
  const { buildWalkGraph, nearestNode, pedestrianPose, stepPedestrians } = await import("../npc/pedestrians");
  const roads = [];
  let id = 1; // (a grid of 100 m blocks: every crossing a junction)
  for (let i = 0; i <= 10; i++)
    for (let j = 0; j < 10; j++) {
      roads.push({ id: `${id++}:0`, kind: "footway", width: 1, points: [i * 100, j * 100, i * 100, (j + 1) * 100] });
      roads.push({ id: `${id++}:0`, kind: "footway", width: 1, points: [j * 100, i * 100, (j + 1) * 100, i * 100] });
    }
  const g = buildWalkGraph(roads);
  const far = nearestNode(g, 1000, 1000)!;
  const run = (home?: { x: number; z: number; r: number }) => {
    const p: Actor = { from: far, to: g.neighbours(far)[0], t: 0, speed: 4, seed: 99, health: 100, home };
    let total = 0, n = 0;
    for (let s = 0; s < 3000; s++) {
      stepPedestrians([p], g, 1, () => 0, (x, z) => ({ x, z }));
      if (s >= 1000) {
        const at = pedestrianPose(p, g);
        total += Math.hypot(at.x, at.z);
        n++;
      }
    }
    return total / n;
  };
  expect(run({ x: 0, z: 0, r: 150 })).toBeLessThan(350);
  expect(run()).toBeGreaterThan(run({ x: 0, z: 0, r: 150 }) + 200); // (a wanderer without one strays far further)
});

test("Dewi keeps to the castle, then the beach, and back", async () => {
  const [DEWI_HAUNTS, DEWI_STAY, steerDewi] = [DEWI.haunts, DEWI.stay, (p: Actor, t: number) => steerCharacter(DEWI, p, t)];
  const d = makeDewi(someone());
  expect(d.home).toMatchObject({ x: DEWI_HAUNTS[0].x, z: DEWI_HAUNTS[0].z });
  steerDewi(d, DEWI_STAY + 1);
  expect(d.home).toMatchObject({ x: DEWI_HAUNTS[1].x, z: DEWI_HAUNTS[1].z });
  steerDewi(d, 2 * DEWI_STAY + 1);
  expect(d.home).toMatchObject({ x: DEWI_HAUNTS[0].x, z: DEWI_HAUNTS[0].z });
});

test("Dewi starts at the castle when he's given the paths", async () => {
  const { buildWalkGraph, pedestrianPose } = await import("../npc/pedestrians");
  const g = buildWalkGraph([
    { id: "1:0", kind: "footway", width: 1, points: [0, 0, 0, 40] },
    { id: "2:0", kind: "footway", width: 1, points: [-700, -500, -600, -500] },
  ]);
  const at = pedestrianPose(makeDewi({ from: g.find(-700, -500)!, to: g.find(-600, -500)!, t: 0, speed: 1, seed: 3, health: 100 }, g), g);
  expect(Math.hypot(at.x - 2, at.z - 7)).toBeLessThan(40);
});

test("a character keeps to each haunt for its stay, in turn", () => {
  const d = makeDewi(someone());
  steerCharacter(DEWI, d, 10);
  expect(d.home).toMatchObject({ x: 2, z: 7, r: 220 });
  steerCharacter(DEWI, d, DEWI.stay + 10);
  expect(d.home).toEqual({ x: -664, z: -481, r: 260 });
  steerCharacter(DEWI, d, DEWI.stay * 2 + 10);
  expect(d.home).toEqual({ x: 2, z: 7, r: 220 });
});

test("a character with no haunts is left to wander", () => {
  const roamer = { ...DEWI, haunts: [] };
  const p = makeCharacter(roamer, someone());
  steerCharacter(roamer, p, 1000);
  expect(p.home).toBeUndefined();
});

test("a character not among the crowd just now (made again, fewer, after a long way) is left alone, not a crash every frame", () => {
  const c = { name: "Dewi", haunts: [{ x: 1, z: 2, r: 5 }], stay: 60, speed: 1, scale: 1, anger: 10 } as unknown as Character;
  expect(() => steerCharacter(c, undefined, 10)).not.toThrow();
});

test("a character's haunt is one of theirs whatever the clock reads (before nought, or not yet a number)", () => {
  const c = { name: "Dewi", haunts: [{ x: 1, z: 2, r: 5 }, { x: 3, z: 4, r: 5 }], stay: 60, speed: 1, scale: 1, anger: 10 } as unknown as Character;
  const p = {} as Actor;
  expect(() => steerCharacter(c, p, -30)).not.toThrow();
  expect(p.home).toEqual({ x: 3, z: 4, r: 5 });
  expect(() => steerCharacter(c, p, Number.NaN)).not.toThrow();
});

test("a character is made even with no one in the crowd to make them from (no paths where play starts yet)", () => {
  const c = { name: "Dewi", haunts: [{ x: 1, z: 2, r: 5 }], stay: 60, speed: 3, scale: 2, anger: 10 } as unknown as Character;
  const a = makeCharacter(c, undefined);
  expect(a).toMatchObject({ speed: 3, scale: 2, health: 100, home: { x: 1, z: 2, r: 5 } });
  expect(Number.isInteger(a.seed)).toBe(true);
});
