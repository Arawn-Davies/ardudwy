import * as THREE from "three";
import { type Pedestrian, type WalkGraph, pedestrianPose } from "./pedestrians";

// Plain coat colours; the figures are generic stand-ins, not anyone in particular.
const COATS = [0x2f4a6b, 0x6b2f3a, 0x3d5a3a, 0x6a5a3c, 0x4a4a52, 0x7a6a8a, 0x8a5a2a, 0x2a5a5a];

const POLICE_COAT = 0x16213d;

/** Give figure `i` a police uniform, or its ordinary coat. */
export function dressPedestrian(mesh: THREE.InstancedMesh, i: number, police: boolean): void {
  mesh.setColorAt(i, new THREE.Color(police ? POLICE_COAT : COATS[i % COATS.length]));
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

/** One instanced figure per pedestrian, the same stand-in shape as the player; room for `capacity`. */
export function buildPedestrianMesh(count: number, capacity = count): THREE.InstancedMesh {
  const geometry = new THREE.CapsuleGeometry(0.26, 1.15, 4, 8).translate(0, 0.83, 0);
  const material = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(capacity, 1));
  mesh.count = count;
  mesh.name = "pedestrians";
  mesh.frustumCulled = false; // they move, so the mesh's bounds are never right for long
  const colour = new THREE.Color();
  for (let i = 0; i < Math.max(capacity, 1); i++) mesh.setColorAt(i, colour.setHex(COATS[i % COATS.length]));
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

const m = new THREE.Matrix4();
const pos = new THREE.Vector3();
const quat = new THREE.Quaternion();
const up = new THREE.Vector3(0, 1, 0);
const across = new THREE.Vector3(1, 0, 0);
const tip = new THREE.Quaternion();
const LYING_LIFT = 0.26; // metres: the figure's radius, so it lies on the ground rather than half in it
const shown = new THREE.Vector3(1, 1, 1);
const hidden = new THREE.Vector3(0, 0, 0);

/**
 * Stand each pedestrian on the ground where they now are; those beyond
 * `range` of the viewer are not drawn. Returns how many are drawn.
 */
export function updatePedestrianMesh(
  mesh: THREE.InstancedMesh,
  peds: Pedestrian[],
  graph: WalkGraph,
  groundHeight: (x: number, z: number) => number,
  viewerX: number,
  viewerZ: number,
  range: number,
): number {
  let drawn = 0;
  mesh.count = Math.min(peds.length, mesh.instanceMatrix.count);
  for (let i = 0; i < mesh.count; i++) {
    const pose = pedestrianPose(peds[i], graph);
    const near = Math.hypot(pose.x - viewerX, pose.z - viewerZ) <= range;
    if (near) drawn++;
    pos.set(pose.x, near ? groundHeight(pose.x, pose.z) + LYING_LIFT * pose.fallen : 0, pose.z);
    // knocked over, they tip forward the way they were thrown
    quat.setFromAxisAngle(up, pose.heading).multiply(tip.setFromAxisAngle(across, (-Math.PI / 2) * pose.fallen));
    mesh.setMatrixAt(i, m.compose(pos, quat, near ? shown : hidden));
  }
  mesh.instanceMatrix.needsUpdate = true;
  return drawn;
}
