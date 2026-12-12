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

  // a tall little city car: 2.9 m long, 1.45 m high
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.64, 2.93), paint);
  body.position.y = 0.52;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.58, 1.75), glass);
  cabin.position.set(0, 1.13, 0.18);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 1.68), paint);
  roof.position.set(0, 1.425, 0.18);
  car.add(body, cabin, roof);

  const wheel = new THREE.CylinderGeometry(0.24, 0.24, 0.17, 16).rotateZ(Math.PI / 2);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const w = new THREE.Mesh(wheel, rubber);
      w.position.set((sx * TRACK) / 2, 0.24, (sz * WHEELBASE) / 2);
      car.add(w);
    }
  }
  return car;
}
