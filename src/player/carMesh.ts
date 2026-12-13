import * as THREE from "three";
import { TRACK, WHEELBASE } from "./car";

/**
 * A plain, unbranded hatchback built from boxes. Its origin is on the ground
 * under the middle of the car and its nose points along -Z.
 */
export function buildCarMesh(): THREE.Group {
  const car = new THREE.Group();
  car.name = "car";
  car.rotation.order = "YXZ";
  const paint = new THREE.MeshStandardMaterial({ color: 0xb4202a, roughness: 0.45, metalness: 0.2 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1d2a33, roughness: 0.2 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.6, 3.9), paint);
  body.position.y = 0.62;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 2.1), glass);
  cabin.position.set(0, 1.19, 0.35);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.06, 2.0), paint);
  roof.position.set(0, 1.49, 0.35);
  car.add(body, cabin, roof);

  const wheel = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 16).rotateZ(Math.PI / 2);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const w = new THREE.Mesh(wheel, rubber);
      w.position.set((sx * TRACK) / 2, 0.32, (sz * WHEELBASE) / 2);
      car.add(w);
    }
  }
  return car;
}
