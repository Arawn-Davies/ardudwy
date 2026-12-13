import * as THREE from "three";
import type { AircraftKind } from "./types";

/** Parts a crash throws clear of the wreck. */
export const PLANE_THROWN_OFF = ["wing", "tailplane", "propeller", "engine"];

/** A small high-wing light aircraft, about 8 m long with an 11 m span, nose along -Z. */
export function buildPlaneMesh(kind: AircraftKind = "light"): THREE.Group {
  if (kind !== "light") return buildJetMesh(kind);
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

/**
 * An airliner, nose along -Z, its middle at y = 0 (the gear's height above the ground): a narrow-body
 * twin-jet (about 33 m long, 34 m span, an engine under each wing) or a wide-body tri-jet (about 55 m,
 * 50 m span, a third engine at the foot of the fin). A plain livery: white, a coloured cheatline and tail.
 */
function buildJetMesh(kind: "twinjet" | "trijet"): THREE.Group {
  const big = kind === "trijet";
  const length = big ? 55 : 33, radius = big ? 3 : 1.9, span = big ? 50 : 34;
  const plane = new THREE.Group();
  plane.name = "plane";
  plane.rotation.order = "YXZ";
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.45, metalness: 0.1 });
  const livery = new THREE.MeshStandardMaterial({ color: big ? 0x1f4e8c : 0x2a8a5a, roughness: 0.45 });
  const grey = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.4, metalness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x18222c, roughness: 0.2, metalness: 0.4 });
  const add = (mesh: THREE.Mesh, name = "") => {
    mesh.name = name;
    mesh.castShadow = true;
    plane.add(mesh);
    return mesh;
  };
  // fuselage: a tube, a rounded nose, a tapering tail cone
  const body = length * 0.78;
  add(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, body, 20).rotateX(Math.PI / 2), white)).position.set(0, radius * 0.3, -length * 0.04);
  add(new THREE.Mesh(new THREE.SphereGeometry(radius, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.6, 1).rotateX(-Math.PI / 2), white)).position.set(0, radius * 0.3, -length * 0.04 - body / 2);
  add(new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.35, radius, length * 0.2, 20).rotateX(Math.PI / 2), white)).position.set(0, radius * 0.5, -length * 0.04 + body / 2 + length * 0.1);
  // cheatline and cockpit windows
  add(new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.01, radius * 1.01, body * 0.98, 20, 1, true, Math.PI * 0.42, Math.PI * 0.16).rotateX(Math.PI / 2), livery)).position.set(0, radius * 0.3, -length * 0.04);
  add(new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.01, radius * 1.01, body * 0.98, 20, 1, true, Math.PI * 1.42, Math.PI * 0.16).rotateX(Math.PI / 2), livery)).position.set(0, radius * 0.3, -length * 0.04);
  add(new THREE.Mesh(new THREE.BoxGeometry(radius * 1.2, radius * 0.35, radius * 0.6), glass)).position.set(0, radius * 0.95, -length * 0.04 - body / 2 - radius * 0.6);
  // swept wings, low on the body
  const wing = (side: number) => {
    const w = add(new THREE.Mesh(new THREE.BoxGeometry(span / 2 - radius, 0.5, big ? 9 : 6), white), "wing");
    w.position.set(side * (span / 4 + radius / 2), -radius * 0.35, -length * 0.02);
    w.rotation.y = -side * 0.45; // swept back (the tip behind the root)
    return w;
  };
  wing(1);
  wing(-1);
  // tail: tailplanes and fin (the fin in the livery colour)
  for (const side of [1, -1]) {
    const t = add(new THREE.Mesh(new THREE.BoxGeometry(span * 0.18, 0.35, big ? 5 : 3.5), white), "tailplane");
    t.position.set(side * span * 0.1, radius * 0.6, length * 0.42);
    t.rotation.y = -side * 0.5;
  }
  const finHeight = big ? 9 : 6.5;
  add(new THREE.Mesh(new THREE.BoxGeometry(0.5, finHeight, big ? 8 : 5.5), livery)).position.set(0, radius * 0.6 + finHeight / 2 + (big ? 1.6 : 0), length * 0.42);
  // engines: one under each wing, and the tri-jet's third at the foot of the fin
  const engine = (x: number, y: number, z: number) => {
    const e = add(new THREE.Mesh(new THREE.CylinderGeometry(big ? 1.4 : 1, big ? 1.2 : 0.85, big ? 6 : 4, 14).rotateX(Math.PI / 2), grey), "engine");
    e.position.set(x, y, z);
  };
  const out = span * (big ? 0.18 : 0.17);
  engine(out, -radius * 0.35 - (big ? 1.8 : 1.3), -length * 0.04 - out * 0.35);
  engine(-out, -radius * 0.35 - (big ? 1.8 : 1.3), -length * 0.04 - out * 0.35);
  if (big) engine(0, radius * 0.6 + 1, length * 0.4);
  return plane;
}
