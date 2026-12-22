/**
 * Inside a carriage: where its seats are (bays of 2+2 facing each other, an aisle down the middle, clear of the
 * doorways and the cab), who sits in them (picked from the train's service, so the same train always carries the
 * same people), and carrying a seat or a camera with the car as it moves.
 *
 * Car-local coordinates are the car's mesh's own (`buildTrainCar`): x across, y up from the rail, z along with the
 * front car's nose at -z. The mesh is placed at a pose (`trainService.pose`) and turned by its heading about y.
 */
import * as THREE from "three";
import { INDOOR_DISTANCE, followCamera } from "../player/walker";

/** A carriage's length, coupling to coupling (m). (Here, not in trainService, which builds from this layout.) */
export const CAR_LENGTH = 23;

/** The floor's height above the rail (as `buildTrainCar` has it). */
export const FLOOR = 1.0;
/** A seat's cushion above the rail: a seated figure's feet (half a leg, 0.45 m, under its hips) just reach the floor. */
export const SEAT_HEIGHT = FLOOR + 0.45;
/** Half the width inside, wall to wall. */
export const INNER_HALF_WIDTH = 1.3;
/** The ceiling above the rail. */
export const CEILING = 3.4;
/** Half the body's length inside, end wall to end wall. */
export const INNER_HALF_LENGTH = (CAR_LENGTH - 0.6) / 2;

/** A seat in the car's own frame; `facing` is which way along z its sitter looks. */
export type Seat = { x: number; z: number; facing: 1 | -1 };
type Pose = { x: number; y: number; z: number; heading: number };

/** The seat you're put in, in the car you board (a passenger never takes it, in either car). */
export const PLAYER_SEAT = 0;

const BAY = 1.9; // (a bay: two rows facing, knee to knee)
const ROW = 0.5; // (each row from its bay's middle)
const DOOR_CLEAR = 1.0; // (the vestibule each side of a doorway)
const END_CLEAR = 1.2;
const CAB = 2.4; // (the front car's cab, behind its nose)

/** The seats in a car (the front car has fewer: its cab). The same list, in the same order, every time. */
export function seatsIn(front: boolean): Seat[] {
  const half = INNER_HALF_LENGTH, door = half / 2;
  const spans: [number, number][] = [
    [-half + END_CLEAR + (front ? CAB : 0), -door - DOOR_CLEAR],
    [-door + DOOR_CLEAR, door - DOOR_CLEAR],
    [door + DOOR_CLEAR, half - END_CLEAR],
  ];
  const seats: Seat[] = [];
  for (const [a, b] of spans) {
    const bays = Math.floor((b - a) / BAY);
    const from = (a + b) / 2 - (bays * BAY) / 2;
    for (let k = 0; k < bays; k++) {
      const mid = from + (k + 0.5) * BAY;
      for (const [z, facing] of [[mid - ROW, 1], [mid + ROW, -1]] as const)
        for (const x of [-1.0, -0.55, 0.55, 1.0]) seats.push({ x, z, facing });
    }
  }
  return seats;
}

/** A string's hash (FNV-1a), unsigned. */
export function hashOf(text: string): number {
  let h = 0x811c9dc5;
  for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), 0x01000193);
  return h >>> 0;
}

/** Numbers 0..1 from a seed (mulberry32): the same seed, the same run. */
function randomFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Which seats (indices into `seatsIn`) a car of a service has people in: 3 to 14, never `keepFree`. */
export function passengerSeats(service: string, car: number, seatCount: number, keepFree?: number): number[] {
  const h = hashOf(`${service}:${car}`);
  const free = [...Array(seatCount).keys()].filter((k) => k !== keepFree);
  const rand = randomFrom(h);
  for (let k = free.length - 1; k > 0; k--) {
    const j = Math.floor(rand() * (k + 1));
    [free[k], free[j]] = [free[j], free[k]];
  }
  return free.slice(0, Math.min(3 + (h % 12), free.length));
}

/** A car-local point in the world, for a car at `pose`. */
function toWorld(pose: Pose, x: number, y: number, z: number) {
  const c = Math.cos(pose.heading), s = Math.sin(pose.heading);
  return { x: pose.x + x * c + z * s, y: pose.y + y, z: pose.z - x * s + z * c };
}

/** Where a seat is in the world for a car at `pose`, and which way its sitter faces (a heading, as a figure's). */
export function seatInWorld(pose: Pose, seat: Seat): Pose {
  // (a figure turned by `heading` faces its -z: the car's way when the seat faces -z, back along it otherwise)
  return { ...toWorld(pose, seat.x, SEAT_HEIGHT, seat.z), heading: pose.heading + (seat.facing === -1 ? 0 : Math.PI) };
}

/** `point` brought inside the car at `pose` (`margin` from its walls, ends, floor and ceiling); unchanged if it is. */
export function keepInCarriage(pose: Pose, point: { x: number; y: number; z: number }, margin = 0.25) {
  const c = Math.cos(pose.heading), s = Math.sin(pose.heading);
  const dx = point.x - pose.x, dz = point.z - pose.z;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const x = clamp(dx * c - dz * s, -(INNER_HALF_WIDTH - margin), INNER_HALF_WIDTH - margin);
  const z = clamp(dx * s + dz * c, -(INNER_HALF_LENGTH - margin), INNER_HALF_LENGTH - margin);
  const y = clamp(point.y - pose.y, FLOOR + margin, CEILING - margin);
  return toWorld(pose, x, y, z);
}

/**
 * Riding, the camera's near plane (m): close enough that the wall beside you is drawn, not cut away, and no closer
 * (the native depth buffer's steps grow as it comes in: roads and water far off would flicker).
 */
export const RIDING_NEAR = 0.25;
const RIDING_CLEAR = 0.4;

/**
 * Riding: the camera, close behind you as indoors (INDOOR_DISTANCE), from your seat's cushion (`at`, so from over
 * the seat backs and out of the windows), and never out of the car's shell.
 */
export function ridingCamera(pose: Pose, at: { x: number; y: number; z: number }, yaw: number, pitch: number) {
  // (kept RIDING_CLEAR off the walls, floor and ceiling: the near plane's corners reach that far)
  return keepInCarriage(pose, followCamera(new THREE.Vector3(at.x, at.y, at.z), yaw, pitch, INDOOR_DISTANCE, 0), RIDING_CLEAR);
}

/** Where a car's mesh is placed (as trainService puts it: on the rail, turned by its heading), as a pose. */
export function carPose(car: THREE.Object3D): Pose {
  return { x: car.position.x, y: car.position.y, z: car.position.z, heading: car.rotation.y };
}
