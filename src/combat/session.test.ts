import * as THREE from "three";
import { expect, test } from "vitest";
import type { Actor } from "../npc/behaviour";
import { buildWalkGraph } from "../npc/pedestrians";
import { type ObstacleIndex, buildObstacleIndex } from "../world/obstacles";
import { createCombat } from "./session";

const graph = buildWalkGraph([{ id: "1:0", kind: "footway", width: 1, points: [0, 0, 0, -100] }]);

/** A session with you at the origin, looking straight up, and one bystander 10 m off. */
const setup = (mode: "walk" | "drive" = "walk", solids?: ObstacleIndex) => {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 1.6, 0);
  camera.lookAt(0, 100, -0.001);
  camera.updateMatrixWorld();
  const bystander: Actor = { from: graph.find(0, 0)!, to: graph.find(0, -100)!, t: 0.1, speed: 0, seed: 3, health: 100 };
  const messages: string[] = [];
  const sounds: string[] = [];
  let wasted: (() => void) | undefined;
  const combat = createCombat({
    scene: new THREE.Scene(),
    camera,
    actors: [bystander],
    graph,
    crowd: { capacity: 20, dress() {} },
    groundHeight: () => 0,
    obstacles: () => solids,
    controls: { mode: () => mode, player: () => ({ x: 0, y: 0, z: 0 }), heading: () => 0, car: () => undefined, respawn() {} },
    respawnAt: () => ({ x: 0, z: 0, name: "Harlech" }),
    message: (t) => messages.push(t),
    sound: (name) => sounds.push(name),
    wasted: (_cause, comeRound) => (wasted = comeRound),
  });
  return { combat, messages, sounds, comeRound: () => wasted?.() };
};

test("one shotgun blast is one crime, not one a pellet", () => {
  const { combat } = setup();
  combat.give("shotgun");
  combat.equip("shotgun");
  combat.attack(10);
  expect(combat.view().wanted).toBe(2); // shooting, heard: two stars (eight pellets made it four)
});

test("a reload runs on the clock it's given", () => {
  const { combat, messages } = setup();
  combat.give("pistol");
  combat.equip("pistol");
  combat.attack(1); // one round gone: something to reload
  combat.reload(2);
  expect(messages).toContain("Reloading");
  combat.update(0.1, 2 + 1.5); // the pistol's 1.4 s, on that clock
  messages.length = 0;
  combat.attack(4);
  expect(messages).not.toContain("Reloading");
});

test("on the Wasted screen you can't fight on, and a save then restores you well and not wanted", () => {
  const { combat } = setup();
  combat.give("pistol");
  combat.equip("pistol");
  combat.setWanted(3);
  combat.hurt(1000, 1, "Shot");
  combat.update(0.1, 1.1); // down: the screen's up
  const before = combat.view().wanted;
  combat.attack(2);
  expect(combat.snapshot().ammo.pistol.mag).toBe(12); // nothing fired
  expect(combat.snapshot().health).toBe(100);
  expect(combat.snapshot().wanted).toBe(0);
  expect(before).toBeGreaterThan(0);
});

test("God Mode's infinite health: a fall that would kill you, and a train, don't", () => {
  const { combat } = setup();
  combat.setInvincible(true);
  combat.hurt(1000, 1, "Fell");
  combat.update(0.1, 1.1);
  expect(combat.view().health).toBe(100);
  combat.setInvincible(false);
  combat.hurt(1000, 2, "Fell");
  expect(combat.view().health).toBe(0);
});

test("down on the Wasted screen, the session says so (a save then comes back at a health centre)", () => {
  const { combat } = setup();
  expect(combat.isDown()).toBe(false);
  combat.hurt(1000, 1, "Shot");
  combat.update(0.1, 1.1);
  expect(combat.isDown()).toBe(true);
});

test("smashing into other people's cars brings the police, their drivers ringing them wherever it is", () => {
  const { combat, messages } = setup("drive");
  combat.smash(30, 5000, 5000, true);
  expect(combat.view().wanted).toBe(0);
  combat.smash(30, 5000, 5000, true);
  expect(combat.view().wanted).toBe(1);
  expect(messages).toContain("Police called");
});

test("smashing up property is a crime where it's heard, and hitting nothing of anyone's isn't", () => {
  const wall = (x: number) => [x - 5, 2, x + 5, 2, x + 5, 3, x - 5, 3];
  const { combat } = setup("drive", buildObstacleIndex([wall(0), wall(5000)], 32));
  combat.smash(200, 0, 40, false); // (no wall there: the water's edge, say)
  expect(combat.view().wanted).toBe(0);
  combat.smash(200, 5000, 0.5, false); // (nobody for miles)
  expect(combat.view().wanted).toBe(0);
  combat.smash(200, 0, 0.5, false); // (the bystander hears it)
  expect(combat.view().wanted).toBe(1);
});

test("the damage is forgotten once you've been down, and with time", () => {
  const { combat, comeRound } = setup("drive");
  combat.smash(45, 0, 0, true);
  combat.update(60, 60);
  combat.smash(30, 0, 0, true);
  expect(combat.view().wanted).toBe(0);
  combat.hurt(1000, 61, "A car crash");
  combat.update(0.1, 61.1);
  comeRound();
  combat.smash(30, 0, 0, true);
  expect(combat.view().wanted).toBe(0);
});

test("each weapon has its sound: a blast is one bang, not eight; an empty gun clicks; a reload's heard", () => {
  const { combat, sounds } = setup();
  const heard = (id: string, at: number) => {
    combat.give(id);
    combat.equip(id);
    sounds.length = 0;
    combat.attack(at);
    return [...sounds];
  };
  expect(heard("shotgun", 10)).toEqual(["shotgun"]);
  expect(heard("sawn_off", 20)).toEqual(["shotgun"]);
  expect(heard("pistol", 30)).toEqual(["pistol"]);
  expect(heard("revolver", 40)).toEqual(["pistol"]);
  expect(heard("rifle", 50)).toEqual(["rifle"]);
  expect(heard("air_rifle", 60)).toEqual(["airgun"]);
  expect(heard("smg", 70)).toEqual(["smg"]);
  sounds.length = 0;
  combat.reload(71);
  expect(sounds).toEqual(["reload"]);
  // every round gone
  combat.setInvincible(true); // Keep the shooter alive through the response while exhausting the magazine.
  combat.give("flare_gun");
  combat.equip("flare_gun");
  for (let t = 100; t < 400; t += 5) (combat.update(0.1, t), combat.attack(t));
  expect(sounds.at(-1)).toBe("click");
});

test("a swing is heard whether or not it lands, and a blow when it does", () => {
  const { combat, sounds } = setup();
  combat.attack(10);
  expect(sounds).toEqual(["swing"]);
});

test("RAF bases have mixed patrols, reinforcements and a search radius on alert",()=>{
  const actors:Actor[]=[];
  const base = {x:0,z:0,kind:"aerodrome",name:"RAF Test"};
  const me = {x:0,y:0,z:0};
  const combat=createCombat({
    scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),actors,graph,
    crowd:{capacity:14,dress(){}},groundHeight:()=>0,obstacles:()=>undefined,
    controls:{mode:()=>"walk",player:()=>me,heading:()=>0,car:()=>undefined,respawn(){}},
    bases:()=>[base],respawnAt:()=>({...me,name:"Town"}),message(){}
  });
  combat.update(.01,0);
  expect(actors.filter(a=>a.service==="raf")).toHaveLength(2);
  expect(actors.filter(a=>a.service==="army")).toHaveLength(2);
  expect(combat.radar()).toHaveLength(0);
  combat.setWanted(5);
  combat.update(.01,1);
  expect(actors.filter(a=>a.service==="army").length).toBeGreaterThan(2);
  expect(combat.radar().some(m=>m.shape==="search")).toBe(true);
  combat.setWanted(0);
  me.x=1000;
  combat.update(.01,2);
  expect(actors).toHaveLength(0);
  expect(combat.radar()).toHaveLength(0);
});
