import type { Actor } from "../npc/behaviour";
import { type WalkGraph, nearestNode } from "../npc/pedestrians";
import { region } from "./active";
import type { Character } from "./api";

/**
 * A region's named characters (Gogledd Cymru's Dewi), as both games run them: each one more person on the paths,
 * at their own size and speed, keeping to their haunts in turn, on the maps, and with their own way of taking
 * being talked to (the region's hook). None if the region names none.
 */
export const CHARACTERS: Character[] = region().characters ?? [];

/** `c`, as a person on the paths (`from`, one of the crowd made for them): at their size and speed, starting at
 * their first haunt. */
export function makeCharacter(c: Character, from: Actor, graph?: WalkGraph): Actor {
  const first = c.haunts[0];
  const at = graph && first ? nearestNode(graph, first.x, first.z) : undefined;
  const to = at !== undefined ? graph!.neighbours(at)[0] : undefined;
  const placed = at !== undefined && to !== undefined ? { from: at, to, t: 0 } : {};
  return { ...from, ...placed, speed: c.speed, scale: c.scale, seed: (from.seed * 7 + 13) >>> 0, ...(first ? { home: { ...first } } : {}) };
}

/** Which of `c`'s haunts they keep to at `seconds` into the game: each for `c.stay` seconds, in turn. */
export function steerCharacter(c: Character, p: Actor, seconds: number): void {
  if (!c.haunts.length) return;
  const h = c.haunts[Math.floor(seconds / c.stay) % c.haunts.length];
  if (p.home?.x !== h.x) p.home = { x: h.x, z: h.z, r: h.r };
}

/** Set `c` on you: angry, off the path, for as long as their anger lasts. */
export function characterAttacks(c: Character, p: Actor, at: { x: number; z: number; heading: number }): void {
  p.mood = "fight";
  p.moodLeft = c.anger;
  p.free = { x: at.x, z: at.z, heading: at.heading };
}
