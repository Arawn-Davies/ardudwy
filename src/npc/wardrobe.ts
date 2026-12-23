import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

function oval(x: number, y: number, z: number, w: number, h: number, d: number) {
  return new THREE.SphereGeometry(1, 10, 7).scale(w,h,d).translate(x,y,z);
}

export function facialFeatures() {
  // Pack the eyes, eyebrows and lips into the same draw, including the
  // instanced faces on nearby pedestrians.
  const features: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex: number) => {
    const colour = new THREE.Color(hex);
    const rgb = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) colour.toArray(rgb, i);
    g.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    features.push(g);
  };
  for (const s of [-1, 1]) {
    const feature = (y: number, z: number, w: number, h: number, d: number, tint: number, tilt = 0) =>
      add(new THREE.SphereGeometry(1, 8, 5).scale(w, h, d).rotateZ(tilt * s)
        .rotateY(-s * 0.35).translate(s * 0.036, y, z), tint);
    feature(0.134, -0.104, 0.015, 0.0048, 0.004, 0xd1bfae);
    feature(0.134, -0.108, 0.005, 0.0047, 0.002, 0x372a21);
    feature(0.139, -0.106, 0.015, 0.0017, 0.003, 0x4c3027, -0.04);
    feature(0.153, -0.102, 0.021, 0.0038, 0.004, 0x342720, -0.1);
  }
  add(oval(0, 0.074, -0.108, 0.023, 0.0045, 0.003), 0x844943);
  add(oval(0, 0.075, -0.111, 0.021, 0.0014, 0.001), 0x472721);
  return mergeGeometries(features);
}

export function face() {
  // Narrow chin, projecting cheeks, forehead, skull and the nape behind the jaw.
  const rings = [[0.025,0.029,-0.063], [0.04,0.063,-0.038], [0.085,0.086,-0.015],
    [0.122,0.096,-0.009], [0.157,0.094,-0.004], [0.194,0.096,0], [0.228,0.081,0.007],
    [0.252,0.047,0.009], [0.258,0,0.009]];
  const skull = new THREE.LatheGeometry(rings.map(([y,r]) => new THREE.Vector2(r,y)), 20);
  const p = skull.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const offset = rings[i % rings.length][2];
    p.setZ(i,p.getZ(i) * 1.1 + offset);
  }
  skull.computeVertexNormals();
  const parts = [skull, oval(0,0.015,0.012,0.067,0.092,0.068),
    oval(0,0.122,-0.111,0.014,0.036,0.018), oval(0,0.104,-0.123,0.016,0.013,0.014)];
  for (const s of [-1,1]) parts.push(oval(s * 0.095,0.118,0,0.014,0.029,0.02));
  return mergeGeometries(parts);
}

export function hair() {
  const scalp = new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = scalp.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const height = 0.138 - z * 0.069;
    const strand = Math.sin(x * 17 + z * 6) * 0.004;
    p.setXYZ(i, x * 0.107 + y * 0.009, height + (0.278 - height) * y + strand, z * 0.119 + 0.008);
  }
  scalp.computeVertexNormals();
  return scalp;
}

export type Outfit = { style: number; hair: number; skin: number; coat: number; police: boolean; beard: boolean; hood: boolean; long: boolean };
export function accessories() {
  const dark = 0x282422;
  const zip = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(0,0.01,-0.136), new THREE.Vector3(0,0.2,-0.12),
    new THREE.Vector3(0,0.48,-0.151), new THREE.Vector3(0,0.59,-0.14),
  ]), 12, 0.005, 4);
  const parts = [
    { joint: "head", name: "features", geometry: facialFeatures(), colour: () => 0xffffff },
    { joint: "head", name: "beard", geometry: oval(0,0.046,-0.059,0.081,0.072,0.062), colour: (o: Outfit) => o.beard ? o.hair : undefined },
    { joint: "head", name: "shades", geometry: mergeGeometries([-1,1].map(s=>oval(s*0.039,0.131,-0.103,0.041,0.026,0.014))), colour: (o: Outfit) => o.style===1 ? 0x202731 : undefined },
    { joint: "head", name: "ponytail", geometry: oval(0,0.043,0.135,0.038,0.159,0.047), colour: (o: Outfit) => o.style===2 ? o.hair : undefined },
    { joint: "torso", name: "scarf", geometry: oval(0,0.606,0,0.159,0.076,0.148), colour: (o: Outfit) => o.style===3 ? 0x9c3c34 : undefined },
    { joint: "torso", name: "rucksack", geometry: mergeGeometries([oval(0,0.343,0.17,0.172,0.252,0.115),oval(0,0.291,0.252,0.136,0.135,0.053)]), colour: (o: Outfit) => o.style===4 ? 0x42553c : undefined },
    { joint: "head", name: "locks", geometry: oval(0,0.084,0.064,0.111,0.156,0.082), colour: (o: Outfit) => o.long ? o.hair : undefined },
    { joint: "torso", name: "zipper", geometry: zip, colour: () => 0x8b8a83 },
    { joint: "torso", name: "hood", geometry: oval(0,0.546,0.113,0.187,0.146,0.093), colour: (o: Outfit) => o.hood ? o.coat : undefined },
    { joint: "head", name: "cap", geometry: mergeGeometries([oval(0,0.235,0,0.118,0.064,0.131),oval(0,0.202,-0.107,0.098,0.009,0.088)]), colour: (o: Outfit) => o.police ? 0x111b2a : o.style===5 ? o.coat : undefined },
    { joint: "torso", name: "vest", geometry: mergeGeometries([-1,1].map(s => oval(s*0.124,0.405,0,0.053,0.22,0.15))), colour: (o: Outfit) => o.police ? 0xc3d64a : undefined },
  ];
  for (const side of ["left","right"]) {
    parts.push({ joint: side+"Leg", name: side+"Boot", geometry: oval(0,-0.843,-0.042,0.079,0.058,0.145), colour: () => dark });
    parts.push({ joint: side+"Arm", name: side+"Hand", geometry: oval(0,-0.668,0,0.043,0.075,0.05), colour: (o: Outfit) => o.skin });
  }
  return parts;
}
