/**
 * Motorbikes left about the towns, as the bicycles are (bikes.ts placeBikes): ridden with a car's pull and
 * a bike's handling, leaning into the turns, to about 100 mph. Anyone may ride one (E).
 */
import * as THREE from "three";

/** Of the car's pull: a little more than a car's (a light machine with a big engine). */
export const MOTORBIKE_POWER = 1.15;
/** m/s, about 105 mph. */
export const MOTORBIKE_TOP = 47;
/** How many are left about the towns, and the seed that places them. */
export const MOTORBIKES = 24;
export const MOTORBIKE_SEED = 29;
/** The paints a motorbike may have. */
export const MOTORBIKE_COLOURS = [0xb02a2a, 0x1d3f8a, 0x161616, 0xd8d8d8, 0xe07a10];
export const motorbikeColourFor = (b: { x: number; z: number }) => MOTORBIKE_COLOURS[Math.floor(Math.abs(b.x * 3 + b.z * 5)) % MOTORBIKE_COLOURS.length];

/** Parked, how far it leans over on its side stand (radians). */
export const STAND_LEAN = 0.15;

const G = 9.81;
const MAX_LEAN = Math.PI / 4;

/**
 * How far a motorbike leans into a turn at `speed` m/s turning at `turn` radians a second (heading rising: to
 * the left): the angle that balances it, atan(v ω / g), to 45 degrees at most. Positive leans left (the mesh's
 * rotation about its length).
 */
export function leanInto(speed: number, turn: number): number {
  if (turn === 0) return 0;
  return Math.max(-MAX_LEAN, Math.min(MAX_LEAN, Math.atan((Math.abs(speed) * turn) / G)));
}

/** In the motorbike's own units (motorbikeMesh.ts): the rider's hips, its pegs and its bars. */
export const MOTORBIKE_HIPS_Z = 0.22;
export const PEG = new THREE.Vector3(0.11, 0.42, 0.34); // (under the hips: the legs bend in their own plane)
export const MOTORBIKE_BARS = new THREE.Vector3(0.3, 1.0, -0.36);

/** The rider's targets on a motorbike, in the figure's own units from its feet: each foot's peg, the bars. */
const off = new THREE.Vector3(0, 0, MOTORBIKE_HIPS_Z);
// (the same every frame: made once, not each frame you ride; read, never changed)
const TARGETS = { left: PEG.clone().setX(-PEG.x).sub(off), right: PEG.clone().sub(off), bars: MOTORBIKE_BARS.clone().sub(off) };
export function motorbikeTargets(): { readonly left: THREE.Vector3; readonly right: THREE.Vector3; readonly bars: THREE.Vector3 } {
  return TARGETS;
}
