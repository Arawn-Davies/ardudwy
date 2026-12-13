import * as THREE from "three";

/** Parts a crash throws clear of the wreck. */
export const PLANE_THROWN_OFF = ["wing", "tailplane", "propeller"];

/** A small high-wing light aircraft, about 8 m long with an 11 m span, nose along -Z. */
export function buildPlaneMesh(): THREE.Group {
  const plane = new THREE.Group();
  plane.name = "plane";
  plane.rotation.order = "YXZ";
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.5 });
  const red = new THREE.MeshStandardMaterial({ color: 0xb0222a, roughness: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x222a33, roughness: 0.3 });
  const part = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, name = "") => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    plane.add(mesh);
  };
  part(1.1, 1.2, 7.6, 0, 0, 0, white); // fuselage
  part(1.12, 0.25, 7.62, 0, -0.2, 0, red); // stripe
  part(1.0, 0.5, 1.2, 0, 0.45, -1.3, dark); // cabin glass
  part(11, 0.14, 1.6, 0, 0.75, -0.9, white, "wing"); // wing, above the cabin
  part(3.6, 0.1, 1.0, 0, 0.2, 3.4, white, "tailplane"); // tailplane
  part(0.12, 1.5, 1.2, 0, 0.9, 3.4, red); // fin
  part(2.0, 0.15, 0.08, 0, 0, -3.9, dark, "propeller"); // propeller
  return plane;
}
