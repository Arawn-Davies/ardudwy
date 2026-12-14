import { SUBSTANCE_IDS, type SubstanceId, substance } from "../items/substances";
import type { Actor } from "./behaviour";
import { type WalkGraph, nearestNode } from "./pedestrians";

/**
 * Dewi: a big hairy man, twice anyone else's size, who runs the paths of the whole coast. Talk to him and
 * it's even odds: he gives you a couple of bags of something, or he goes for you. He's on the maps (a big
 * footprint). Shared by the web game and the native ports.
 */

export const DEWI_NAME = "Dewi";
/** Twice everyone else's size. */
export const DEWI_SCALE = 2;
/** He runs everywhere (people walk at about 1.2 m/s). */
export const DEWI_SPEED = 4;
/** How long he stays angry once he's gone for you, seconds. */
const DEWI_ANGER = 25;
/** Bags he hands over when he's in a good mood. */
const DEWI_GIFT = 2;

/**
 * Where he hangs about, in Harlech: the castle, and the beach (the car park at the end of Ffordd Glan Môr).
 * World metres from the world's fixed origin (world.toml: E 258100, N 331250); E 258102 N 331243 and
 * E 257436 N 331731.
 */
export const DEWI_HAUNTS = [
  { name: "Castell Harlech", x: 2, z: 7, r: 220 },
  { name: "Harlech beach", x: -664, z: -481, r: 260 },
] as const;
/** Seconds he keeps to one before wandering over to the other. */
export const DEWI_STAY = 240;

/** Dewi, as a person on the paths: running, drawn twice the size, starting at the castle. */
export function makeDewi(from: Actor, graph?: WalkGraph): Actor {
  const at = graph ? nearestNode(graph, DEWI_HAUNTS[0].x, DEWI_HAUNTS[0].z) : undefined;
  const to = at !== undefined ? graph!.neighbours(at)[0] : undefined;
  const placed = at !== undefined && to !== undefined ? { from: at, to, t: 0 } : {};
  return { ...from, ...placed, speed: DEWI_SPEED, scale: DEWI_SCALE, seed: (from.seed * 7 + 13) >>> 0, home: { ...DEWI_HAUNTS[0] } };
}

/** Which of his haunts he keeps to at `seconds` into the game: the castle, then the beach, and back. */
export function steerDewi(p: Actor, seconds: number): void {
  const h = DEWI_HAUNTS[Math.floor(seconds / DEWI_STAY) % DEWI_HAUNTS.length];
  if (p.home?.x !== h.x) p.home = { x: h.x, z: h.z, r: h.r };
}

export type DewiOutcome = { kind: "gift"; id: SubstanceId; count: number; say: string } | { kind: "attack"; say: string };

/** What talking to him gets you: even odds, a gift or a beating (`rand` in [0, 1)). */
export function talkToDewi(rand: () => number): DewiOutcome {
  if (rand() < 0.5) {
    const id = SUBSTANCE_IDS[Math.floor(rand() * SUBSTANCE_IDS.length) % SUBSTANCE_IDS.length];
    return {
      kind: "gift",
      id,
      count: DEWI_GIFT,
      say: `Dewi grins through his beard and presses ${DEWI_GIFT} bags of ${substance(id).name.toLowerCase()} into your hand.`,
    };
  }
  return { kind: "attack", say: "Dewi doesn't like the look of you. He's coming for you." };
}

/** Set him on you: angry, off the path, for a while. */
export function dewiAttacks(p: Actor, at: { x: number; z: number; heading: number }): void {
  p.mood = "fight";
  p.moodLeft = DEWI_ANGER;
  p.free = { x: at.x, z: at.z, heading: at.heading };
}
