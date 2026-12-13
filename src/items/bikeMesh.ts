import * as THREE from "three";

/** A bicycle about 1.7 m long, front wheel along -Z, standing on y = 0. */
export function buildBikeMesh(colour = 0x2a6fb0): THREE.Group {
  const bike = new THREE.Group();
  bike.name = "bicycle";
  const frame = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.4, metalness: 0.5 });
  const black = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.8 });
  const wheel = (z: number) => {
    const w = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 6, 18), black);
    w.rotation.y = Math.PI / 2;
    w.position.set(0, 0.36, z);
    bike.add(w);
  };
  wheel(-0.55);
  wheel(0.55);
  const bar = (len: number, x: number, y: number, z: number, rx: number, m: THREE.Material = frame) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, len), m);
    b.position.set(x, y, z);
    b.rotation.x = rx;
    bike.add(b);
  };
  bar(0.75, 0, 0.62, -0.05, 0.25); // top tube
  bar(0.72, 0, 0.48, 0.18, -0.9); // seat tube, down to the pedals
  bar(0.6, 0, 0.5, -0.32, 0.9); // down tube
  bar(0.55, 0, 0.45, 0.42, 0.35); // back to the rear wheel
  bar(0.5, 0, 0.62, -0.55, Math.PI / 2 - 0.3); // forks up to the bars
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.035, 0.035), black);
  handle.position.set(0, 0.88, -0.48);
  bike.add(handle);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.24), black);
  seat.position.set(0, 0.84, 0.22);
  bike.add(seat);
  bike.traverse((o) => (o.castShadow = true));
  return bike;
}
