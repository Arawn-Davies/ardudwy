import * as THREE from "three";

/**
 * A model of each weapon to hold in the hand. Built in the hand's frame: the
 * grip at the origin, a gun's barrel along -Z (forward when the arm is raised
 * to aim), a melee weapon's length along -Y (down the arm, swung over).
 * Sizes in metres at full scale; figures are drawn at their own scale.
 */

const mat = (colour: number, rough = 0.6, metal = 0) => new THREE.MeshStandardMaterial({ color: colour, roughness: rough, metalness: metal });
const STEEL = mat(0x2b2d30, 0.35, 0.6);
const WOOD = mat(0x6b4426, 0.7);
const BLACK = mat(0x151515, 0.5, 0.2);

function box(g: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  g.add(mesh);
  return mesh;
}
function rod(g: THREE.Group, r: number, len: number, y: number, m: THREE.Material, r2 = r) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r2, len, 10), m);
  mesh.position.set(0, y, 0);
  mesh.castShadow = true;
  g.add(mesh);
  return mesh;
}

/** A model of weapon `id` to hold, or undefined for bare fists. */
export function buildWeaponMesh(id: string): THREE.Group | undefined {
  const g = new THREE.Group();
  g.name = `weapon:${id}`;
  switch (id) {
    case "fists":
      return undefined;
    case "cricket_bat":
      rod(g, 0.017, 0.28, -0.1, mat(0x222244)); // taped handle
      box(g, 0.11, 0.55, 0.035, 0, -0.5, 0, mat(0xd9c08a, 0.8));
      break;
    case "crowbar": {
      rod(g, 0.013, 0.75, -0.3, mat(0xa02020, 0.4, 0.5));
      const hook = box(g, 0.025, 0.09, 0.025, 0, -0.69, 0.04, mat(0xa02020, 0.4, 0.5));
      hook.rotation.x = 0.8;
      break;
    }
    case "golf_club":
      rod(g, 0.012, 0.95, -0.4, mat(0xc8c8c8, 0.3, 0.8));
      box(g, 0.04, 0.05, 0.11, 0, -0.9, 0.03, STEEL);
      break;
    case "hammer":
      rod(g, 0.016, 0.3, -0.1, WOOD);
      box(g, 0.03, 0.04, 0.14, 0, -0.27, 0, STEEL);
      break;
    case "machete":
      rod(g, 0.018, 0.13, -0.02, BLACK);
      box(g, 0.05, 0.48, 0.006, 0.005, -0.33, 0, mat(0xb8bcc0, 0.25, 0.8));
      break;
    case "leek":
      rod(g, 0.022, 0.32, -0.12, mat(0xe8f0e0, 0.5)); // the white
      rod(g, 0.03, 0.35, -0.45, mat(0x3f7a3a, 0.6), 0.022); // the green, frosted
      break;
    case "love_spoon":
      box(g, 0.05, 0.55, 0.015, 0, -0.25, 0, mat(0xb7864f, 0.6));
      box(g, 0.06, 0.06, 0.016, 0, -0.18, 0, mat(0x8a5f33)); // carved heart
      rod(g, 0.07, 0.03, -0.6, mat(0xb7864f, 0.6)).rotation.z = Math.PI / 2; // the bowl
      break;
    case "daffodil":
      rod(g, 0.03, 0.6, -0.28, mat(0x4f9a3a, 0.3));
      rod(g, 0.09, 0.08, -0.62, mat(0xf3d21a, 0.3), 0.05); // trumpet
      box(g, 0.24, 0.02, 0.24, 0, -0.6, 0, mat(0xfff07a, 0.3)); // petals
      break;
    case "wet_fish": {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), mat(0x6f8fa8, 0.15, 0.4));
      body.scale.set(0.6, 3.5, 1);
      body.position.y = -0.22;
      g.add(body);
      box(g, 0.01, 0.06, 0.09, 0, -0.01, 0, mat(0x6f8fa8, 0.15, 0.4)); // tail, in the hand
      break;
    }
    case "slate":
      box(g, 0.3, 0.42, 0.03, 0, -0.18, 0, mat(0x3a4250, 0.9));
      break;
    case "pistol":
    case "flare_gun":
      box(g, 0.03, 0.1, 0.04, 0, 0, 0, id === "flare_gun" ? mat(0xe25a12) : BLACK); // grip
      box(g, 0.032, 0.04, 0.19, 0, 0.06, -0.06, id === "flare_gun" ? mat(0xe25a12) : STEEL);
      break;
    case "revolver":
      box(g, 0.03, 0.1, 0.04, 0, 0, 0, WOOD);
      rod(g, 0.022, 0.05, 0.06, STEEL).rotation.x = Math.PI / 2;
      box(g, 0.018, 0.018, 0.2, 0, 0.065, -0.12, STEEL);
      break;
    case "shotgun":
    case "sawn_off": {
      const long = id === "shotgun";
      box(g, 0.035, 0.08, 0.32, 0, 0.0, 0.17, WOOD); // stock
      box(g, 0.035, 0.035, long ? 0.75 : 0.35, 0, 0.05, long ? -0.36 : -0.16, STEEL);
      if (long) box(g, 0.04, 0.04, 0.18, 0, 0.02, -0.3, WOOD); // pump
      break;
    }
    case "smg":
      box(g, 0.035, 0.09, 0.04, 0, 0, 0, BLACK);
      box(g, 0.04, 0.06, 0.3, 0, 0.06, -0.08, BLACK);
      box(g, 0.025, 0.14, 0.03, 0, -0.04, -0.12, BLACK); // magazine
      break;
    case "rifle":
    case "air_rifle":
      box(g, 0.035, 0.09, 0.4, 0, 0, 0.18, WOOD);
      box(g, 0.022, 0.022, 0.75, 0, 0.05, -0.45, id === "rifle" ? STEEL : mat(0x2c4a2a, 0.4, 0.4));
      if (id === "rifle") rod(g, 0.018, 0.22, 0.1, BLACK).rotation.x = Math.PI / 2; // scope
      break;
    default:
      box(g, 0.05, 0.4, 0.05, 0, -0.18, 0, STEEL);
  }
  return g;
}
