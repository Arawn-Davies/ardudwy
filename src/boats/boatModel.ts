import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BOATS, type BoatKind } from "./boat";

/**
 * The boats, made procedurally as the train is: a hull lofted from cross-sections (a keel, the bilge's turn,
 * the topsides up to the gunwale; fine at the bow, a transom at the stern), gunwales along its top, and what
 * each kind carries: seats and oars in rowlocks, an outboard, a deck and cabin with an inboard, a mast with its
 * boom, sail, rigging and pennant, a jet ski's seat and handlebars. Its own frame: x across, y up from the
 * waterline, z along, the bow at -z (forward, as a mesh turned to its heading).
 */
const HULL_COLOURS: Record<BoatKind, number> = { rowing: 0x6b4a2e, dinghy: 0xe8e4da, motor: 0xf2f2ee, yacht: 0x1d3557, jetski: 0xd7263d };

/** Hull depth below the waterline and freeboard above it, metres. */
const DRAFT: Record<BoatKind, number> = { rowing: 0.2, dinghy: 0.25, motor: 0.5, yacht: 1.2, jetski: 0.2 };
const FREEBOARD: Record<BoatKind, number> = { rowing: 0.4, dinghy: 0.45, motor: 0.8, yacht: 0.9, jetski: 0.5 };

function section(kind: BoatKind, u: number) {
  const { width } = BOATS[kind];
  const draft = DRAFT[kind], free = FREEBOARD[kind];
  const fine = Math.sin(Math.min(1, u * 1.6) * (Math.PI / 2)); // (fine at the bow, full aft)
  const transom = kind === "rowing" || kind === "dinghy" || kind === "motor" || kind === "jetski" ? 0.85 : 0.6;
  const half = (width / 2) * fine * (u > 0.75 ? 1 - (1 - transom) * ((u - 0.75) / 0.25) : 1);
  return { half, bilge: half * 0.75, keel: draft * (0.4 + 0.6 * fine), sheer: free * (1 + 0.25 * (1 - u) ** 2) };
}

// Follow both sides of the hull exactly, including the tapered bow and transom.
function sole(kind: BoatKind): THREE.BufferGeometry {
  const y = kind === "rowing" || kind === "dinghy" ? 0.13 : FREEBOARD[kind] * 0.98;
  const pos: number[] = [], indices: number[] = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    const { half, bilge, keel, sheer } = section(kind, u);
    const w = bilge + (half - bilge) * (y + keel * 0.6) / (sheer + keel * 0.6);
    const z = (u - 0.5) * BOATS[kind].length;
    pos.push(-w, y, z, w, y, z);
    const k = i * 2;
    if (i) indices.push(k - 2, k, k + 1, k - 2, k + 1, k - 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function hullGeometry(kind: BoatKind): THREE.BufferGeometry {
  const { length } = BOATS[kind];
  const N = 16; // sections along it
  const ring = (u: number): THREE.Vector3[] => {
    const s = section(kind, u), z = -length / 2 + u * length;
    return [
      new THREE.Vector3(-s.half, s.sheer, z),
      new THREE.Vector3(-s.bilge, -s.keel * 0.6, z),
      new THREE.Vector3(0, -s.keel, z),
      new THREE.Vector3(s.bilge, -s.keel * 0.6, z),
      new THREE.Vector3(s.half, s.sheer, z),
    ];
  };
  const pos: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  let prev = ring(0);
  for (let i = 1; i <= N; i++) {
    const next = ring(i / N);
    for (let k = 0; k < 4; k++) {
      // (outward faces: wound so their normals point out of the hull)
      tri(prev[k], prev[k + 1], next[k + 1]);
      tri(prev[k], next[k + 1], next[k]);
    }
    prev = next;
  }
  // the transom: the stern's end, closed
  for (let k = 1; k < 4; k++) tri(prev[0], prev[k + 1], prev[k]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** The hull's top edge, port and starboard, as thin strips (the gunwales). */
function gunwaleGeometry(kind: BoatKind): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const path = Array.from({ length: 17 }, (_, i) => {
      const u = i / 16, { half, sheer } = section(kind, u);
      return new THREE.Vector3(side * half, sheer, (u - 0.5) * BOATS[kind].length);
    });
    parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 20, 0.029, 5));
  }
  return mergeGeometries(parts)!;
}

const mesh = (name: string, g: THREE.BufferGeometry, colour: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: colour, roughness: 0.6, ...o }));
  m.name = name;
  return m;
};
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const rod = (r: number, len: number) => new THREE.CylinderGeometry(r, r, len, 6);

export function buildBoat(kind: BoatKind): THREE.Group {
  const { length, width } = BOATS[kind];
  const free = FREEBOARD[kind];
  const g = new THREE.Group();
  g.name = `boat-${kind}`;
  if (kind === "jetski") {
    g.add(mesh("hull", hullGeometry(kind), HULL_COLOURS.jetski, { roughness: 0.35, side: THREE.DoubleSide }));
    // closed over: a jet ski's a sealed hull, its deck just under the sheer
    g.add(mesh("deck", sole(kind), 0xf2f2ee, { roughness: 0.35 }));
    g.add(mesh("seat", box(0.45, 0.2, 1.1, 0, free + 0.1, 0.35), 0x1a1a1a));
    const bars = mergeGeometries([box(0.12, 0.45, 0.12, 0, free + 0.22, -0.45), rod(0.025, 0.7).rotateZ(Math.PI / 2).translate(0, free + 0.45, -0.5)])!;
    g.add(mesh("handlebars", bars, 0x2b2b2b));
    return g;
  }
  g.add(mesh("hull", hullGeometry(kind), HULL_COLOURS[kind], { side: THREE.DoubleSide }));
  g.add(mesh("gunwale", gunwaleGeometry(kind), kind === "rowing" ? 0x4a3220 : 0x8a6a48));
  if (kind === "rowing" || kind === "dinghy") {
    g.add(mesh("floor", sole(kind), kind === "rowing" ? 0x94633b : 0x989d94));
    // thwarts across it
    const thwarts = [-0.2, 0.25].map((u) => box(width * 0.8, 0.05, 0.3, 0, free * 0.55, u * length));
    g.add(mesh("seats", mergeGeometries(thwarts)!, 0x8a6a48));
  }
  if (kind === "rowing") {
    // oars in their rowlocks, each side, blades in the water
    for (const side of [-1, 1]) {
      const oar = new THREE.Group();
      oar.name = "oar";
      const shaft = rod(0.025, 2.6).rotateZ(Math.PI / 2).translate(side * 1.3, 0, 0);
      const blade = box(0.5, 0.02, 0.14, side * 2.45, 0, 0);
      oar.add(mesh("oarShaft", mergeGeometries([shaft, blade])!, 0xc8a26b));
      oar.position.set(side * (width / 2), free, -0.05 * length);
      oar.rotation.z = -side * 0.25; // (dipping to the water, the blades outboard and down)
      g.add(oar);
    }
  }
  if (kind === "dinghy") {
    const ob = mergeGeometries([box(0.3, 0.35, 0.4, 0, free + 0.15, length / 2 + 0.15), box(0.08, 0.7, 0.1, 0, free - 0.3, length / 2 + 0.18)])!;
    g.add(mesh("outboard", ob, 0x2b2b2b));
  }
  if (kind === "motor" || kind === "yacht") {
    g.add(mesh("deck", sole(kind), 0xd9cfb8));
  }
  if (kind === "motor") {
    g.add(mesh("cabin", box(width * 0.7, 0.9, length * 0.3, 0, free + 0.45, -length * 0.05), 0xf2f2ee));
    g.add(mesh("windscreen", box(width * 0.68, 0.45, 0.05, 0, free + 0.95, -length * 0.2), 0x24323e, { roughness: 0.1, metalness: 0.4 }));
    g.add(mesh("inboard", box(0.7, 0.4, 0.8, 0, free + 0.2, length * 0.35), 0x5a5a5a));
  }
  if (kind === "yacht") {
    g.add(mesh("cabin", box(width * 0.6, 0.6, length * 0.3, 0, free + 0.3, 0), 0xf2f2ee));
    const mastH = 10.5;
    g.add(mesh("mast", rod(0.07, mastH).translate(0, free + mastH / 2, -length * 0.12), 0xc0c4c8, { metalness: 0.6 }));
    // the rig: the boom and sail swing together, about the mast, to the wind
    const rig = new THREE.Group();
    rig.name = "rig";
    rig.position.set(0, 0, -length * 0.12);
    rig.add(mesh("boom", rod(0.05, length * 0.45).rotateX(Math.PI / 2).translate(0, free + 1.1, length * 0.225), 0xc0c4c8, { metalness: 0.6 }));
    const sail = new THREE.BufferGeometry();
    sail.setAttribute("position", new THREE.Float32BufferAttribute([0, free + mastH - 0.3, 0, 0, free + 1.15, 0, 0, free + 1.15, length * 0.44], 3));
    sail.computeVertexNormals();
    rig.add(mesh("sail", sail, 0xf4f1e8, { side: THREE.DoubleSide, roughness: 0.8 }));
    g.add(rig);
    const stays = mergeGeometries([
      rod(0.01, Math.hypot(mastH, length * 0.38)).rotateX(-Math.atan2(length * 0.38, mastH)).translate(0, free + mastH / 2, -length * 0.31),
      rod(0.01, Math.hypot(mastH, length * 0.6)).rotateX(Math.atan2(length * 0.6, mastH)).translate(0, free + mastH / 2, length * 0.18),
    ])!;
    g.add(mesh("rigging", stays, 0x9aa0a6, { metalness: 0.7 }));
    const pennant = mesh("pennant", box(0.02, 0.15, 0.6, 0, free + mastH + 0.05, 0.3), 0xc8102e);
    const flag = new THREE.Group();
    flag.name = "pennantMount";
    flag.position.set(0, 0, -length * 0.12);
    flag.add(pennant);
    g.add(flag);
  }
  return g;
}

/** Turn a yacht's sail and pennant to the wind (`from`, a heading pointing into it), as the boat lies. */
export function trimToWind(g: THREE.Object3D, boatHeading: number, windFrom: number): void {
  const rig = g.getObjectByName("rig"), pennant = g.getObjectByName("pennantMount");
  // the wind's direction across the boat: the boom out to the side the wind blows to, at most 80°
  let rel = windFrom - boatHeading;
  rel = Math.atan2(Math.sin(rel), Math.cos(rel));
  if (rig) rig.rotation.y = Math.sign(rel || 1) * Math.min(Math.PI * 0.45, Math.PI - Math.abs(rel)) * -1;
  if (pennant) pennant.rotation.y = rel; // (streams downwind: its tail aft, turned by the wind across it)
}
