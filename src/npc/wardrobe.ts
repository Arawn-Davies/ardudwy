import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

function oval(x: number, y: number, z: number, w: number, h: number, d: number) {
  return new THREE.SphereGeometry(1, 10, 7).scale(w,h,d).translate(x,y,z);
}

export function facialFeatures() {
  const features = [];
  for (const s of [-1,1]) {
    features.push(oval(s * 0.036,0.138,-0.102,0.013,0.004,0.003),
      oval(s * 0.038,0.153,-0.101,0.02,0.0045,0.004));
  }
  features.push(oval(0,0.075,-0.107,0.022,0.0026,0.002));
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

export type Outfit = { hair: number; skin: number; coat: number; police: boolean; beard: boolean; hood: boolean; long: boolean };
export function accessories() {
  const dark = 0x282422;
  const zip = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(0,0.01,-0.136), new THREE.Vector3(0,0.2,-0.12),
    new THREE.Vector3(0,0.48,-0.151), new THREE.Vector3(0,0.59,-0.14),
  ]), 12, 0.005, 4);
  const parts = [
    { joint: "head", name: "features", geometry: facialFeatures(), colour: () => dark },
    { joint: "head", name: "beard", geometry: oval(0,0.046,-0.059,0.081,0.072,0.062), colour: (o: Outfit) => o.beard ? o.hair : undefined },
    { joint: "head", name: "locks", geometry: oval(0,0.084,0.064,0.111,0.156,0.082), colour: (o: Outfit) => o.long ? o.hair : undefined },
    { joint: "torso", name: "zipper", geometry: zip, colour: () => 0x8b8a83 },
    { joint: "torso", name: "hood", geometry: oval(0,0.546,0.113,0.187,0.146,0.093), colour: (o: Outfit) => o.hood ? o.coat : undefined },
    { joint: "head", name: "cap", geometry: mergeGeometries([oval(0,0.235,0,0.118,0.064,0.131),oval(0,0.202,-0.107,0.098,0.009,0.088)]), colour: (o: Outfit) => o.police ? 0x111b2a : undefined },
    { joint: "torso", name: "vest", geometry: mergeGeometries([-1,1].map(s => oval(s*0.124,0.405,0,0.053,0.22,0.15))), colour: (o: Outfit) => o.police ? 0xc3d64a : undefined },
  ];
  for (const side of ["left","right"]) {
    parts.push({ joint: side+"Leg", name: side+"Boot", geometry: oval(0,-0.843,-0.042,0.079,0.058,0.145), colour: () => dark });
    parts.push({ joint: side+"Arm", name: side+"Hand", geometry: oval(0,-0.668,0,0.043,0.075,0.05), colour: (o: Outfit) => o.skin });
  }
  return parts;
}
