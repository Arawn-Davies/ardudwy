import * as THREE from "three";
import { TRACK, WHEELBASE } from "./car";

/**
 * A plain, unbranded hatchback built from boxes. Its origin is on the ground
 * under the middle of the car and its nose points along -Z.
 */
export function buildCarMesh(): THREE.Group {
  const root = new THREE.Group();
  root.name = "car";
  root.rotation.order = "YXZ";
  // the bodywork, in a group of its own so it can be sized for the kind of car (setCarKind)
  const car = new THREE.Group();
  car.name = "shell";
  root.add(car);
  const paint = new THREE.MeshStandardMaterial({ color: 0xb4202a, roughness: 0.45, metalness: 0.2 });
  // see-through glass, with seats and a wheel inside
  const glass = new THREE.MeshStandardMaterial({
    color: 0xa8c0cc,
    roughness: 0.05,
    metalness: 0.1,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  const trim = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.9 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 });

  // a tall little city car: 2.9 m long, 1.45 m high
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.64, 2.93), paint);
  body.position.y = 0.52;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.58, 1.75), glass);
  cabin.position.set(0, 1.13, 0.18);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 1.68), paint);
  roof.position.set(0, 1.425, 0.18);
  cabin.renderOrder = 1; // drawn after what is inside it
  car.add(body, cabin, roof);
  for (const side of [-1, 1]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.46), trim);
    seat.position.set(side * 0.3, 0.9, 0.2);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.55, 0.1), trim);
    back.position.set(side * 0.3, 1.15, 0.45);
    car.add(seat, back);
  }
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, 0.3), trim);
  dash.position.set(0, 1.0, -0.55);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 8, 20), trim);
  wheel.position.set(0.3, 1.07, -0.35); // right-hand drive
  wheel.rotation.x = -1.1;
  car.add(dash, wheel);

  const tyre = new THREE.CylinderGeometry(0.24, 0.24, 0.17, 16).rotateZ(Math.PI / 2);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const w = new THREE.Mesh(tyre, rubber);
      w.position.set((sx * TRACK) / 2, 0.24, (sz * WHEELBASE) / 2);
      car.add(w);
    }
  }
  return root;
}

/** Size the car's body for its kind (a hatchback as built; an SUV bigger all round). */
export function setCarShape(root: THREE.Object3D, scale: [number, number, number]): void {
  root.getObjectByName("shell")?.scale.set(...scale);
}

/** Repaint the car's bodywork. */
export function setCarPaint(root: THREE.Object3D, colour: number): void {
  const shell = root.getObjectByName("shell") as THREE.Group | undefined;
  const body = shell?.children[0] as THREE.Mesh | undefined;
  (body?.material as THREE.MeshStandardMaterial | undefined)?.color.setHex(colour);
}
