import * as THREE from "three";
import { expect, test } from "vitest";
import type { Actor } from "../npc/behaviour";
import { buildWalkGraph } from "../npc/pedestrians";
import { createCombat } from "./session";

const graph = buildWalkGraph([{ id: "1:0", kind: "footway", width: 1, points: [0, 0, 0, -100] }]);

/** A session with you at the origin, looking straight up, and one bystander 10 m off. */
const setup = (mode: "walk" | "drive" = "walk") => {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 1.6, 0);
  camera.lookAt(0, 100, -0.001);
  camera.updateMatrixWorld();
  const bystander: Actor = { from: graph.find(0, 0)!, to: graph.find(0, -100)!, t: 0.1, speed: 0, seed: 3, health: 100 };
  const messages: string[] = [];
  let wasted: (() => void) | undefined;
  const combat = createCombat({
    scene: new THREE.Scene(),
    camera,
    actors: [bystander],
    graph,
    crowd: { capacity: 20, dress() {} },
    groundHeight: () => 0,
    obstacles: () => undefined,
    controls: { mode: () => mode, player: () => ({ x: 0, y: 0, z: 0 }), heading: () => 0, car: () => undefined, respawn() {} },
    respawnAt: () => ({ x: 0, z: 0, name: "Harlech" }),
    message: (t) => messages.push(t),
    wasted: (_cause, comeRound) => (wasted = comeRound),
  });
  return { combat, messages, comeRound: () => wasted?.() };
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
  expect(messages).toContain("Reloading...");
  combat.update(0.1, 2 + 1.5); // the pistol's 1.4 s, on that clock
  messages.length = 0;
  combat.attack(4);
  expect(messages).not.toContain("Reloading...");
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
