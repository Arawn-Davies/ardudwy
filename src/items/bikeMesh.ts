import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// one geometry per frame colour (shared by every bike that colour) and one material for them all:
// a bicycle is a single draw, not nine
const geometries = new Map<number, THREE.BufferGeometry>();
let material: THREE.MeshStandardMaterial | undefined;

function bikeGeometry(colour: number): THREE.BufferGeometry {
  const cached = geometries.get(colour);
  if (cached) return cached;
  const parts: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, hex: number) => {
    const c = new THREE.Color(hex);
    const n = g.attributes.position.count;
    const rgb = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) rgb.set([c.r, c.g, c.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    parts.push(g.toNonIndexed());
  };
  const BLACK = 0x1b1b1b;
  for (const z of [-0.55, 0.55]) paint(new THREE.TorusGeometry(0.34, 0.035, 6, 18).rotateY(Math.PI / 2).translate(0, 0.36, z), BLACK);
  const bar = (len: number, y: number, z: number, rx: number) => paint(new THREE.BoxGeometry(0.04, 0.04, len).rotateX(rx).translate(0, y, z), colour);
  bar(0.75, 0.62, -0.05, 0.25); // top tube
  bar(0.72, 0.48, 0.18, -0.9); // seat tube, down to the pedals
  bar(0.6, 0.5, -0.32, 0.9); // down tube
  bar(0.55, 0.45, 0.42, 0.35); // back to the rear wheel
  bar(0.525, 0.62, -0.515, Math.PI / 2 + 0.13); // forks, from the front hub up to the bars (raked forward, not back)
  paint(new THREE.BoxGeometry(0.5, 0.035, 0.035).translate(0, 0.88, -0.48), BLACK); // handlebars
  paint(new THREE.BoxGeometry(0.12, 0.05, 0.24).translate(0, 0.84, 0.22), BLACK); // seat
  const merged = mergeGeometries(parts)!;
  geometries.set(colour, merged);
  return merged;
}

/** A bicycle about 1.7 m long, front wheel along -Z, standing on y = 0. */
/** Where the rider sits on the bike: the hips on the saddle. */
export const BIKE_SEAT = { y: 0.29, z: 0.27 };

export function buildBikeMesh(colour = 0x2a6fb0): THREE.Group {
  const bike = new THREE.Group();
  bike.name = "bicycle";
  bike.userData.colour = colour; // (its paint goes with it: worked out from where it stands, it changed as it moved)
  material ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.3 });
  const mesh = new THREE.Mesh(bikeGeometry(colour), material);
  mesh.castShadow = true;
  bike.add(mesh);
  return bike;
}
