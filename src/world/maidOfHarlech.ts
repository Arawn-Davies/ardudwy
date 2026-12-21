/**
 * The Maid of Harlech: Lockheed P-38F-1 Lightning 41-7677 of the 49th Fighter Squadron, ditched on the sands of
 * Morfa Harlech on 27 September 1942 by 2nd Lt Robert F Elliott (out of fuel on a gunnery flight from Llanbedr;
 * he walked away). Buried in the intertidal sand, she came up in 2007 and again in 2014, and has been a
 * scheduled monument since 2019 (Cadw ME269). Drawn as she showed then: the central nacelle, the twin booms
 * with their engines, the wing and tailplane between them, half sunk in the sand, weathered and weed-dark.
 * (The game's sea has no tide: where she lies is under it, so she shows as at low water, her back above it.)
 * 11.53 m nose to tail (along z, the nose at -z), 15.85 m wingtip to wingtip (along x). The sand is y 0.
 */
import * as THREE from "three";

const ALLOY = 0x8c9089; // (bare aluminium, dulled by eighty years of sea and sand)
const WEED = 0x4d4c38;
const RUST = 0x6e5a44; // (the steel of the engines' superchargers and the gun bay)

export const P38_LENGTH = 11.53;
export const P38_SPAN = 15.85;

export function buildMaidOfHarlech(): THREE.Group {
  const g = new THREE.Group();
  g.name = "maidOfHarlech";
  const alloy = new THREE.MeshStandardMaterial({ color: ALLOY, roughness: 0.85, metalness: 0.35 });
  const weed = new THREE.MeshStandardMaterial({ color: WEED, roughness: 1 });
  const rust = new THREE.MeshStandardMaterial({ color: RUST, roughness: 1 });
  const nose = -P38_LENGTH / 2; // (z of the nose's tip; the tail is at +P38_LENGTH / 2)
  const add = (name: string, m: THREE.Mesh) => {
    m.name = `maidOfHarlech:${name}`;
    g.add(m);
    return m;
  };
  // along z: a cylinder (its axis turned from y to z), centred at (x, y, z)
  const along = (name: string, r0: number, r1: number, len: number, x: number, y: number, z: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 12), mat);
    m.rotation.x = Math.PI / 2; // (the top, radius r1, toward +z: the tail)
    m.position.set(x, y, z);
    return add(name, m);
  };

  // the wing: a thin slab just at the sand's surface, tapering out past the booms to the tips
  const wingZ = nose + 4.6; // (the wing's middle, about a third of the way back)
  const centre = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.32, 2.7), alloy);
  centre.position.set(0, -0.06, wingZ);
  add("wing", centre);
  for (const s of [-1, 1]) {
    const outer = new THREE.Mesh(new THREE.BoxGeometry(P38_SPAN / 2 - 2.3, 0.22, 1.9), alloy);
    outer.position.set(s * (2.3 + (P38_SPAN / 2 - 2.3) / 2), -0.1, wingZ - 0.2);
    outer.rotation.z = s * 0.02; // (the tips a little lower, where the sand holds them)
    add(`wing:${s < 0 ? "left" : "right"}`, outer);
  }

  // the central nacelle: the cockpit and guns, its back half sunk and the canopy long gone
  along("nacelle", 0.55, 0.62, 5.0, 0, 0.32, nose + 2.6, alloy);
  const noseCone = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 8), rust);
  noseCone.position.set(0, 0.32, nose + 0.15);
  noseCone.scale.set(1, 1, 0.6);
  add("nose", noseCone);
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.12, 1.4), weed); // (the open cockpit, full of sand)
  cockpit.position.set(0, 0.9, nose + 3.0);
  add("cockpit", cockpit);

  // the booms, each from its engine back to a fin, the tailplane between them
  const BOOM_X = 2.4;
  for (const s of [-1, 1]) {
    const side = s < 0 ? "left" : "right";
    along(`engine:${side}`, 0.62, 0.7, 3.2, s * BOOM_X, 0.42, nose + 2.4, rust);
    const spinner = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 6), weed); // (the propellers sheared off in the ditching)
    spinner.position.set(s * BOOM_X, 0.42, nose + 0.75);
    add(`spinner:${side}`, spinner);
    along(`boom:${side}`, 0.5, 0.3, 6.6, s * BOOM_X, 0.18, nose + 4.0 + 3.3, alloy);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.7, 1.0), alloy); // (the fins' tops, all that shows)
    fin.position.set(s * BOOM_X, 0.45, P38_LENGTH / 2 - 0.6);
    add(`fin:${side}`, fin);
  }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(BOOM_X * 2 + 0.6, 0.12, 1.3), alloy);
  tail.position.set(0, 0.12, P38_LENGTH / 2 - 0.65);
  add("tailplane", tail);
  // weed on her back
  const growth = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 2.2), weed);
  growth.position.set(0, 0.95, nose + 1.4);
  add("weed", growth);
  return g;
}
