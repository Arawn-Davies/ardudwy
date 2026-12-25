/**
 * A castle's floodlights, for the native ports (the web game's: world.ts buildStructure): warm glows on the ground
 * just outside its walls, every 18 degrees round, after dark. The light they throw up the walls is the shader's
 * (ports/core/src/render.cpp uFlood).
 */
import * as THREE from "three";
import { LAMPLIGHT, lightMesh } from "./lampPools";

type Box = { x0: number; z0: number; x1: number; z1: number };
const EVERY = 18; // degrees
const CAPACITY = 200;
/** Nearer than this (metres) a castle's walls are looked for, once in so many frames, till they're loaded. */
const LOOK_WITHIN = 1500, LOOK_EVERY = 60;

/** `built`: whether there's a building or a castle's wall at (x, z), of those loaded. */
export function createFloodlights(add: (o: THREE.Object3D) => void, ground: (x: number, z: number) => number, built: (x: number, z: number) => boolean) {
  const mesh = lightMesh("floodlights", new THREE.SphereGeometry(1, 16, 12).scale(5, 1.75, 5), 0xffb860, 0.95, LAMPLIGHT.glow, CAPACITY);
  add(mesh);
  const known = new Set<string>();
  let waiting: Box[] = [], frame = 0;
  const m = new THREE.Matrix4();
  const place = ({ x0, z0, x1, z1 }: Box): boolean => {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const at: [number, number][] = [];
    for (let a = 0; a < 360; a += EVERY) {
      const dx = Math.cos((a * Math.PI) / 180), dz = Math.sin((a * Math.PI) / 180);
      // from outside the castle inwards to the outer wall (the middle is an open courtyard)
      let r = 0.5 + Math.min((x1 - x0) / 2 / Math.max(Math.abs(dx), 1e-6), (z1 - z0) / 2 / Math.max(Math.abs(dz), 1e-6));
      while (r > 0 && !built(cx + dx * r, cz + dz * r)) r -= 0.5;
      if (r > 0) at.push([cx + dx * (r + 1), cz + dz * (r + 1)]);
    }
    if (at.length < 180 / EVERY) return false; // (its walls aren't all here yet)
    for (const [x, z] of at) {
      if (mesh.count >= CAPACITY) break;
      mesh.setMatrixAt(mesh.count++, m.makeTranslation(x, ground(x, z) + 1, z));
    }
    mesh.instanceMatrix.needsUpdate = true;
    return true;
  };
  return {
    /** A castle there, its walls within `box`. */
    round(box: Box) {
      const key = `${Math.round(box.x0)}_${Math.round(box.z0)}`;
      if (known.has(key)) return;
      known.add(key);
      waiting.push(box);
    },
    /** Each frame, from (x, z): shown after dark (`on`). */
    update(x: number, z: number, on: boolean) {
      mesh.visible = on;
      if (!on || !waiting.length || frame++ % LOOK_EVERY) return;
      waiting = waiting.filter((b) => Math.hypot((b.x0 + b.x1) / 2 - x, (b.z0 + b.z1) / 2 - z) > LOOK_WITHIN || !place(b));
    },
  };
}
