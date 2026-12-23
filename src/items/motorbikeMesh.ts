// A motorbike, laid out for the people's figure (as the bicycle is: bikeMesh.ts) and drawn at their scale.
// -Z forward, y up, its wheels on y = 0.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { FIGURE_SCALE } from "../npc/human";
import { MOTORBIKE_BARS, PEG } from "./motorbikes";
import { buildNitroFlames } from "../player/nitroFx";
import { type Parts, painted, tube } from "./parts";

const WHEEL = 0.32;
const REAR = new THREE.Vector3(0, WHEEL, 0.62);
const FRONT = new THREE.Vector3(0, WHEEL, -0.74);
const BLACK = 0x141414;
const STEEL = 0xa8adb3;
const CHROME = 0xd6d9dc;

function wheelParts(parts: Parts) {
  painted(parts, new THREE.TorusGeometry(WHEEL - 0.06, 0.065, 8, 24).rotateY(Math.PI / 2), BLACK); // a fat tyre
  painted(parts, new THREE.TorusGeometry(WHEEL - 0.12, 0.012, 4, 24).rotateY(Math.PI / 2), STEEL); // the rim
  painted(parts, new THREE.CylinderGeometry(0.045, 0.045, 0.12, 10).rotateZ(Math.PI / 2), STEEL); // the hub
  for (let k = 0; k < 5; k++) painted(parts, new THREE.BoxGeometry(0.02, WHEEL - 0.12, 0.03).translate(0, (WHEEL - 0.12) / 2, 0).rotateX((k / 5) * Math.PI * 2), STEEL); // cast spokes
  painted(parts, new THREE.CylinderGeometry(0.13, 0.13, 0.015, 16).rotateZ(Math.PI / 2).translate(0.07, 0, 0), STEEL); // the brake disc
}

function bodyParts(parts: Parts, colour: number) {
  painted(parts, new THREE.BoxGeometry(0.3, 0.3, 0.46).translate(0, 0.42, -0.04), 0x3a3d42); // the engine
  for (const k of [-1, 0, 1]) painted(parts, new THREE.BoxGeometry(0.34, 0.025, 0.4).translate(0, 0.5 + k * 0.06, -0.04), 0x55595f); // its fins
  painted(parts, new THREE.BoxGeometry(0.34, 0.22, 0.5).translate(0, 0.82, -0.14), colour); // the tank
  painted(parts, new THREE.BoxGeometry(0.28, 0.08, 0.56).translate(0, 0.86, 0.3), BLACK); // the seat
  painted(parts, new THREE.BoxGeometry(0.22, 0.14, 0.34).translate(0, 0.84, 0.62), colour); // the tail
  painted(parts, new THREE.BoxGeometry(0.12, 0.05, 0.03).translate(0, 0.86, 0.79), 0xc81414); // the tail light
  painted(parts, new THREE.BoxGeometry(0.3, 0.05, 0.16).translate(0, 0.66, -0.74), colour); // the front mudguard
  for (const s of [-1, 1]) {
    const mirror = new THREE.Vector3(s * 0.34, 1.16, -0.43);
    tube(parts, new THREE.Vector3(s * 0.2, 1.0, -0.36), mirror, 0.009, BLACK);
    painted(parts, new THREE.SphereGeometry(1, 8, 5).scale(0.071, 0.042, 0.018).translate(...mirror.toArray()), BLACK);
    painted(parts, new THREE.CircleGeometry(1, 10).scale(0.06, 0.033, 1).translate(mirror.x, mirror.y, mirror.z + 0.019), 0x93aabc);
    for (const z of [-0.51, 0.7]) painted(parts, new THREE.SphereGeometry(0.031, 6, 4).translate(s * 0.15, 0.82, z), 0xe8891b);
    tube(parts, new THREE.Vector3(s * 0.09, 1.0, -0.42), new THREE.Vector3(s * 0.09, WHEEL, FRONT.z), 0.028, CHROME); // the forks
    tube(parts, new THREE.Vector3(s * 0.12, 0.44, 0.14), new THREE.Vector3(s * 0.12, WHEEL, REAR.z), 0.025, 0x2a2a2a); // the swingarm
    tube(parts, new THREE.Vector3(s * 0.1, 0.84, 0.36), new THREE.Vector3(s * 0.12, 0.5, 0.5), 0.02, STEEL); // the shocks
    painted(parts, new THREE.BoxGeometry(0.06, 0.03, 0.09).translate(s * PEG.x, PEG.y, PEG.z), STEEL); // the pegs
  }
  tube(parts, new THREE.Vector3(-MOTORBIKE_BARS.x, MOTORBIKE_BARS.y, MOTORBIKE_BARS.z), new THREE.Vector3(MOTORBIKE_BARS.x, MOTORBIKE_BARS.y, MOTORBIKE_BARS.z), 0.018, BLACK); // the bars
  tube(parts, new THREE.Vector3(0, 0.96, -0.4), new THREE.Vector3(0, MOTORBIKE_BARS.y, MOTORBIKE_BARS.z), 0.02, CHROME);
  painted(parts, new THREE.CylinderGeometry(0.09, 0.08, 0.1, 14).rotateX(Math.PI / 2).translate(0, 0.9, -0.56), CHROME); // the headlight
  painted(parts, new THREE.CylinderGeometry(0.075, 0.075, 0.012, 14).rotateX(Math.PI / 2).translate(0, 0.9, -0.615), 0xfff3c0); // its glass
  tube(parts, new THREE.Vector3(0.16, 0.32, -0.1), new THREE.Vector3(0.2, 0.44, 0.78), 0.04, CHROME); // the exhaust
}

const geometries = new Map<string, THREE.BufferGeometry>();
let material: THREE.MeshStandardMaterial | undefined;
function geometry(key: string, make: (parts: Parts) => void): THREE.BufferGeometry {
  const cached = geometries.get(key);
  if (cached) return cached;
  const parts: Parts = [];
  make(parts);
  const merged = mergeGeometries(parts)!;
  geometries.set(key, merged);
  return merged;
}

/**
 * A motorbike in paint `colour`. `ridden`: its wheels apart, to turn (turnMotorbike), and its pegs named
 * (`peg:left`, `peg:right`) for the rider's feet; else one draw.
 */
export function buildMotorbikeMesh(colour = 0xb02a2a, ridden = false): THREE.Group {
  const bike = new THREE.Group();
  bike.name = "motorbike";
  bike.scale.setScalar(FIGURE_SCALE);
  bike.userData.colour = colour;
  material ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.4 });
  const mesh = (g: THREE.BufferGeometry, name: string) => {
    const m = new THREE.Mesh(g, material);
    m.name = name;
    m.castShadow = true;
    return m;
  };
  if (!ridden) {
    bike.add(mesh(geometry(`parked:${colour}`, (parts) => {
      bodyParts(parts, colour);
      const w = geometry("wheel", wheelParts);
      parts.push(w.clone().translate(REAR.x, REAR.y, REAR.z), w.clone().translate(FRONT.x, FRONT.y, FRONT.z));
    }), "body"));
    return bike;
  }
  bike.add(mesh(geometry(`body:${colour}`, (parts) => bodyParts(parts, colour)), "body"));
  for (const [name, hub] of [["wheel:rear", REAR], ["wheel:front", FRONT]] as const) {
    const w = mesh(geometry("wheel", wheelParts), name);
    w.position.copy(hub);
    bike.add(w);
  }
  bike.add(buildNitroFlames([[0.2, 0.44, 0.8]], 1.4)); // (nitrous, from the exhaust: nitroFx.ts)
  for (const s of [-1, 1]) {
    const peg = new THREE.Object3D();
    peg.name = s > 0 ? "peg:right" : "peg:left";
    peg.position.set(s * PEG.x, PEG.y, PEG.z);
    bike.add(peg);
  }
  return bike;
}

/** A ridden motorbike's wheels turned to `wheel` (radians). */
export function turnMotorbike(bike: THREE.Object3D, wheel: number): void {
  for (const name of ["wheel:rear", "wheel:front"]) {
    const w = bike.getObjectByName(name);
    if (w) w.rotation.x = -wheel;
  }
}
