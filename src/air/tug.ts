/**
 * The airfield's tug: stopped on the ground in an aircraft, V (R3) has it towed out to the end of the runway,
 * lined up for take-off: turned on the spot towards it, pulled straight there at a tug's pace, and turned along
 * the runway. Shared by the web game and the native ports; each moves the aircraft and draws the tug ahead of it.
 */
import * as THREE from "three";
import { type Parts, painted } from "../items/parts";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** A tug's pace towing, metres a second (about 9 mph), and how fast it turns the aircraft, radians a second. */
export const TOW_SPEED = 4;
const TURN = 0.35;
/** How far from the runway's end a tug will come out for you, metres (the airfield, not the next town). */
export const TOW_REACH = 3000;
/** Already lined up there (no tow wanted): this close, and facing along it. */
const THERE = 5;

type Pose = { x: number; z: number; heading: number };
/** A tow under way: where it started and ends, and how far through it is (seconds). */
export type Tow = { from: Pose; to: Pose; face: number; turn1: number; roll: number; turn2: number; t: number };

/** The signed turn from heading a to b, -π to π. */
const turnFrom = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** A tow for an aircraft (stopped, on the ground, near the airfield) to `runway`'s end; undefined if it can't
 * be towed, or is there already. */
export function startTow(a: Pose & { speed: number; grounded: boolean }, runway: Pose): Tow | undefined {
  if (!a.grounded || Math.abs(a.speed) > 1) return undefined;
  const d = Math.hypot(runway.x - a.x, runway.z - a.z);
  if (d > TOW_REACH) return undefined;
  if (d < THERE && Math.cos(a.heading - runway.heading) > 0.98) return undefined;
  const face = d < 0.5 ? a.heading : Math.atan2(-(runway.x - a.x), -(runway.z - a.z));
  return { from: { ...a }, to: { ...runway }, face, turn1: Math.abs(turnFrom(a.heading, face)) / TURN, roll: d / TOW_SPEED, turn2: Math.abs(turnFrom(face, runway.heading)) / TURN, t: 0 };
}

/** What V (R3) does in an aircraft: a tow to the runway's end, and what to say (or only why not). */
export function callTug(a: Pose & { speed: number; grounded: boolean }, runway: Pose): { tow?: Tow; say: string } {
  if (!a.grounded || Math.abs(a.speed) > 1) return { say: "Stop on the ground first, then call the tug." };
  if (Math.hypot(runway.x - a.x, runway.z - a.z) > TOW_REACH) return { say: "There's no tug out here: it's the airfield's." };
  const tow = startTow(a, runway);
  return tow ? { tow, say: "The tug's here: towing you out to the end of the runway." } : { say: "You're at the end of the runway already." };
}

/** The tow `dt` seconds on: where the aircraft is now, and whether it's done (at the runway's end, lined up). */
export function stepTow(tow: Tow, dt: number): Pose & { done: boolean } {
  tow.t += dt;
  const { from, to, face, turn1, roll, turn2 } = tow;
  if (tow.t < turn1) return { x: from.x, z: from.z, heading: from.heading + turnFrom(from.heading, face) * (tow.t / turn1), done: false };
  if (tow.t < turn1 + roll) {
    const k = (tow.t - turn1) / roll;
    return { x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k, heading: face, done: false };
  }
  if (tow.t < turn1 + roll + turn2) return { x: to.x, z: to.z, heading: face + turnFrom(face, to.heading) * ((tow.t - turn1 - roll) / turn2), done: false };
  return { x: to.x, z: to.z, heading: to.heading, done: true };
}

/** Where the tug stands for an aircraft at `a`, `length` long: ahead of its nose on the towbar, facing it. */
export function tugAt(a: Pose, length: number): Pose {
  const ahead = length / 2 + 3.5;
  return { x: a.x - Math.sin(a.heading) * ahead, z: a.z - Math.cos(a.heading) * ahead, heading: a.heading + Math.PI };
}

/** A tug: a low yellow body, a cab at its back, four wheels, a towbar out of its front. Faces -z (north). */
export function buildTugMesh(): THREE.Group {
  const parts: Parts = [];
  const YELLOW = 0xe0b020, DARK = 0x26282b, GLASS = 0x6f8fa8;
  painted(parts, new THREE.BoxGeometry(2.2, 0.7, 4).translate(0, 0.65, 0), YELLOW);
  painted(parts, new THREE.BoxGeometry(1.6, 0.9, 1.3).translate(0, 1.45, 1.1), YELLOW);
  painted(parts, new THREE.BoxGeometry(1.5, 0.55, 1.32).translate(0, 1.55, 1.1), GLASS);
  painted(parts, new THREE.BoxGeometry(0.12, 0.12, 3.5).translate(0, 0.45, -3.6), DARK); // (the towbar)
  painted(parts, new THREE.BoxGeometry(2.3, 0.12, 4.1).translate(0, 0.3, 0), DARK); // (the bumper all round)
  const body = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
  const wheels: Parts = [];
  for (const [x, z] of [[-1.05, -1.3], [1.05, -1.3], [-1.05, 1.3], [1.05, 1.3]]) painted(wheels, new THREE.CylinderGeometry(0.42, 0.42, 0.35, 12).rotateZ(Math.PI / 2).translate(x, 0.42, z), DARK);
  const tyres = new THREE.Mesh(mergeGeometries(wheels), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.15, 0.25).translate(0, 2.0, 1.1), new THREE.MeshStandardMaterial({ color: 0xff9020, emissive: 0xff7010, emissiveIntensity: 1 }));
  const g = new THREE.Group();
  g.add(body, tyres, beacon);
  g.name = "tug";
  return g;
}
