import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { FIGURE_SCALE } from "../npc/human";

// A bicycle laid out as a real one for the people's figure (npc/human.ts: hips 0.9 high, legs 0.9 long, arms
// 0.64), in its units, then drawn at the people's own scale (FIGURE_SCALE), so a rider's feet reach the pedals
// and their hands the bars. -Z is forward, y up, the wheels standing on y = 0.
const WHEEL = 0.34; // radius
const REAR = new THREE.Vector3(0, WHEEL, 0.52); // the hubs
const FRONT = new THREE.Vector3(0, WHEEL, -0.56);
/** The bottom bracket (the cranks' axle) and the cranks' length, in the bike's own units. */
export const BB = new THREE.Vector3(0, 0.28, 0.06);
export const CRANK = 0.17;
const PEDAL_OUT = 0.12; // each pedal this far out from the middle
const SEAT = new THREE.Vector3(0, 0.84, 0.2); // the seat tube's top
const HEAD_TOP = new THREE.Vector3(0, 0.86, -0.46);
const HEAD_FOOT = new THREE.Vector3(0, 0.66, -0.5);
/** Where the hands go: the bars' grips, each side. */
export const BARS = new THREE.Vector3(0.22, 0.95, -0.44);
/** Where the rider's hips sit, on the saddle: the figure's own hips are 0.9 up from its feet. */
const HIPS_Z = 0.22;
/** Where the rider's figure stands in the bike's place (the car's, while cycling): its hips on the saddle. */
export const BIKE_SEAT = { y: 0, z: HIPS_Z * FIGURE_SCALE };
const GEAR = 2.6; // the back wheel turns this many times to a turn of the cranks

const BLACK = 0x1b1b1b;
const STEEL = 0x9aa0a6;

/** The cranks' angle after riding `distance` metres on from `crank` (radians: the wheel's turn, geared down). */
export function crankAfter(crank: number, distance: number): number {
  return (crank + distance / (WHEEL * FIGURE_SCALE) / GEAR) % (Math.PI * 2);
}

/** The wheels' turn after riding `distance` metres on from `wheel` (radians). */
export function wheelAfter(wheel: number, distance: number): number {
  return (wheel + distance / (WHEEL * FIGURE_SCALE)) % (Math.PI * 2);
}

/** Where a pedal is at crank angle `crank`, in the bike's own units: `side` -1 the left, 1 the right (a half turn on). */
export function pedalAt(crank: number, side: -1 | 1): THREE.Vector3 {
  const a = crank + (side > 0 ? 0 : Math.PI);
  return new THREE.Vector3(side * PEDAL_OUT, BB.y - CRANK * Math.cos(a), BB.z + CRANK * Math.sin(a)); // (the bottom pedal going back as you ride)
}

type Parts = THREE.BufferGeometry[];
const painted = (parts: Parts, g: THREE.BufferGeometry, hex: number) => {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) rgb.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
  parts.push(g.index ? g.toNonIndexed() : g);
};
/** A tube from `a` to `b`, `r` thick. */
const tube = (parts: Parts, a: THREE.Vector3, b: THREE.Vector3, r: number, hex: number) => {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r, r, len, 6, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  painted(parts, g, hex);
};

/** A wheel about its own hub (at the origin): its tyre, rim, hub and spokes. */
function wheelParts(parts: Parts) {
  painted(parts, new THREE.TorusGeometry(WHEEL - 0.02, 0.022, 6, 24).rotateY(Math.PI / 2), BLACK); // the tyre
  painted(parts, new THREE.TorusGeometry(WHEEL - 0.05, 0.008, 4, 24).rotateY(Math.PI / 2), STEEL); // the rim
  painted(parts, new THREE.CylinderGeometry(0.02, 0.02, 0.07, 8).rotateZ(Math.PI / 2), STEEL); // the hub
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI;
    const spoke = new THREE.BoxGeometry(0.005, (WHEEL - 0.05) * 2, 0.005).rotateX(a);
    painted(parts, spoke, STEEL);
  }
}

/** The cranks about the bottom bracket (at the origin): the two arms, the pedals, the chainring. */
function crankParts(parts: Parts) {
  for (const side of [-1, 1] as const) {
    const down = side > 0 ? -1 : 1; // (the right arm down at crank 0, the left up)
    painted(parts, new THREE.BoxGeometry(0.02, CRANK, 0.03).translate(side * 0.07, (down * CRANK) / 2, 0), STEEL);
    const pedal = pedalAt(0, side).sub(BB);
    painted(parts, new THREE.BoxGeometry(0.09, 0.02, 0.06).translate(pedal.x, pedal.y, pedal.z), BLACK);
  }
  painted(parts, new THREE.TorusGeometry(0.09, 0.008, 4, 20).rotateY(Math.PI / 2).translate(0.05, 0, 0), STEEL); // the chainring
}

/** The frame, saddle, bars and the chain: what doesn't move. */
function frameParts(parts: Parts, colour: number) {
  tube(parts, SEAT, HEAD_TOP, 0.018, colour); // top tube
  tube(parts, BB, SEAT, 0.02, colour); // seat tube
  tube(parts, BB, HEAD_FOOT, 0.022, colour); // down tube
  tube(parts, HEAD_FOOT, HEAD_TOP, 0.024, colour); // head tube
  for (const s of [-1, 1]) {
    const side = (v: THREE.Vector3) => v.clone().setX(s * 0.04);
    tube(parts, side(BB), side(REAR), 0.012, colour); // chain stays
    tube(parts, side(SEAT), side(REAR), 0.011, colour); // seat stays
    tube(parts, side(HEAD_FOOT), side(FRONT), 0.012, colour); // forks
  }
  tube(parts, HEAD_TOP, new THREE.Vector3(0, BARS.y, BARS.z), 0.014, STEEL); // stem
  tube(parts, new THREE.Vector3(-BARS.x - 0.03, BARS.y, BARS.z), new THREE.Vector3(BARS.x + 0.03, BARS.y, BARS.z), 0.013, BLACK); // the bars
  tube(parts, SEAT, new THREE.Vector3(0, 0.88, HIPS_Z), 0.012, STEEL); // seat post
  painted(parts, new THREE.BoxGeometry(0.13, 0.05, 0.26).translate(0, 0.9, HIPS_Z - 0.02), BLACK); // saddle
  tube(parts, BB.clone().setX(0.05).add(new THREE.Vector3(0, 0.09, 0)), REAR.clone().setX(0.05).add(new THREE.Vector3(0, 0.04, 0)), 0.005, BLACK); // the chain
  tube(parts, BB.clone().setX(0.05).add(new THREE.Vector3(0, -0.09, 0)), REAR.clone().setX(0.05).add(new THREE.Vector3(0, -0.04, 0)), 0.005, BLACK);
}

// one geometry per frame colour (shared by every bike that colour) and one material for them all: a parked
// bicycle is a single draw
const geometries = new Map<string, THREE.BufferGeometry>();
let material: THREE.MeshStandardMaterial | undefined;
function geometry(key: string, make: (parts: Parts) => void): THREE.BufferGeometry {
  const cached = geometries.get(key);
  if (cached) return cached;
  const parts: Parts = [];
  make(parts);
  const merged = mergeGeometries(parts)!;
  geometries.set(key, merged);
  return merged;
}
const at = (g: THREE.BufferGeometry, p: THREE.Vector3) => g.clone().translate(p.x, p.y, p.z);

/**
 * A bicycle, about 1.7 of its own units long (1 m at the people's scale), front wheel along -Z, standing on y = 0.
 * `ridden`: its wheels and cranks apart, to turn (turnBike), and each pedal named (`pedal:left`, `pedal:right`)
 * for the rider's feet; else one draw, the cranks set at an angle.
 */
export function buildBikeMesh(colour = 0x2a6fb0, ridden = false): THREE.Group {
  const bike = new THREE.Group();
  bike.name = "bicycle";
  bike.scale.setScalar(FIGURE_SCALE);
  bike.userData.colour = colour; // (its paint goes with it: worked out from where it stands, it changed as it moved)
  material ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.3 });
  const mesh = (g: THREE.BufferGeometry, name: string) => {
    const m = new THREE.Mesh(g, material);
    m.name = name;
    m.castShadow = true;
    return m;
  };
  if (!ridden) {
    bike.add(
      mesh(
        geometry(`parked:${colour}`, (parts) => {
          frameParts(parts, colour);
          const wheel = geometry("wheel", wheelParts);
          parts.push(at(wheel, REAR), at(wheel, FRONT), at(geometry("crank", crankParts).clone().rotateX(0.6), BB));
        }),
        "frame",
      ),
    );
    return bike;
  }
  bike.add(mesh(geometry(`frame:${colour}`, (parts) => frameParts(parts, colour)), "frame"));
  for (const [name, hub] of [["wheel:rear", REAR], ["wheel:front", FRONT]] as const) {
    const w = mesh(geometry("wheel", wheelParts), name);
    w.position.copy(hub);
    bike.add(w);
  }
  const crank = mesh(geometry("crank", crankParts), "crank");
  crank.position.copy(BB);
  for (const side of [-1, 1] as const) {
    const pedal = new THREE.Object3D();
    pedal.name = side > 0 ? "pedal:right" : "pedal:left";
    pedal.position.copy(pedalAt(0, side).sub(BB));
    crank.add(pedal);
  }
  bike.add(crank);
  const bars = new THREE.Object3D();
  bars.name = "bars";
  bars.position.set(0, BARS.y, BARS.z);
  bike.add(bars);
  return bike;
}

/** A ridden bike's cranks at `crank` and its wheels turned to `wheel` (radians). */
export function turnBike(bike: THREE.Object3D, crank: number, wheel: number): void {
  const c = bike.getObjectByName("crank");
  if (c) c.rotation.x = -crank; // (pedalAt's sense: the right pedal forward, then up, as you ride)
  for (const name of ["wheel:rear", "wheel:front"]) {
    const w = bike.getObjectByName(name);
    if (w) w.rotation.x = -wheel;
  }
}

/** The rider's targets, in the figure's own units from its feet (where BIKE_SEAT puts it): each pedal, the bars. */
export function riderTargets(crank: number): { left: THREE.Vector3; right: THREE.Vector3; bars: THREE.Vector3 } {
  const off = new THREE.Vector3(0, 0, HIPS_Z);
  return { left: pedalAt(crank, -1).sub(off), right: pedalAt(crank, 1).sub(off), bars: BARS.clone().sub(off) };
}
