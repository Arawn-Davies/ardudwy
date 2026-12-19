import * as THREE from "three";
import { GATEWAY_HALF, RESERVOIR_GATE } from "./reservoir";
import { region } from "../region/active";

/** The reservoir gate's meshes: all of it (`group`), and the leaf that swings on its hinge (`leaf`). */
export type ReservoirGate = { group: THREE.Group; leaf: THREE.Group };

/** How far the gate swings open (radians), and how fast it gets there (per second). */
const OPEN_ANGLE = -1.75;
const SWING = 3;

/**
 * The gate (a five-bar farm gate on two posts), hung in the gap in the reservoir's boundary wall and lined up
 * with it, on the ground `ground` gives. The web game and the ports both draw it.
 */
export function buildReservoirGate(ground: (x: number, z: number) => number): ReservoirGate {
  const group = new THREE.Group();
  const leaf = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x6b7378, roughness: 0.5, metalness: 0.6 });
  const y0 = ground(RESERVOIR_GATE.x, RESERVOIR_GATE.z);
  const [x0, z0, x1, z1] = region().privateZones?.[0]?.wall ?? [0, 0, 1, 0];
  const wallDir = { x: x1 - x0, z: z1 - z0 }; // the wall's direction either side of the gateway
  const len = Math.hypot(wallDir.x, wallDir.z);
  const ux = wallDir.x / len, uz = wallDir.z / len;
  const width = GATEWAY_HALF * 2 - 0.2;
  const hinge = new THREE.Group();
  hinge.position.set(RESERVOIR_GATE.x - ux * (width / 2), y0, RESERVOIR_GATE.z - uz * (width / 2));
  hinge.rotation.y = Math.atan2(-uz, ux);
  for (const h of [0.25, 0.5, 0.75, 1.0, 1.25]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(width, 0.06, 0.06), metal);
    bar.position.set(width / 2, h, 0);
    leaf.add(bar);
  }
  for (const x of [0.03, width / 2, width - 0.03]) {
    const upright = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.3, 0.06), metal);
    upright.position.set(x, 0.65, 0);
    leaf.add(upright);
  }
  hinge.add(leaf);
  group.add(hinge);
  const wood = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.9 });
  const post = (x: number, z: number) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.6, 8), wood);
    m.position.set(x, ground(x, z) + 0.8, z);
    m.castShadow = true;
    group.add(m);
  };
  post(hinge.position.x, hinge.position.z);
  post(RESERVOIR_GATE.x + ux * (width / 2), RESERVOIR_GATE.z + uz * (width / 2));
  return { group, leaf };
}

/** The gate swinging, `dt` seconds on, to where it's set: open or shut. */
export function swingGate(g: ReservoirGate, open: boolean, dt: number): void {
  const want = open ? OPEN_ANGLE : 0;
  g.leaf.rotation.y += (want - g.leaf.rotation.y) * Math.min(1, dt * SWING);
}
