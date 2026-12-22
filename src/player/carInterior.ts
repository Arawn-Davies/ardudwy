import * as THREE from "three";
import { Builder, SHOULDER_K, WS0, glassFoot, headliningInto, lowerGrid, patch, rows } from "./carShape";

// Inside the hatchback, in life-size metres for life-size people: the cabin's floor and door cards, the headlining,
// the seats, the dashboard with its binnacle, dials, vents and console, the wheel on its column, the pedals. In
// fabric and plastic greys, each part's colour its vertices' (a handful of meshes, one material).

const FABRIC = 0x44464c, FABRIC_DARK = 0x323439, PLASTIC = 0x2a2b2f, PLASTIC_SOFT = 0x3a3c40, LINING = 0x8a8b8d;
const DIAL = 0x0e0f11, CHROME = 0xa9adb2, NEEDLE = 0xe0601c;
/** The door cards' faces, this far in from the body's. */
const SKIN = 0.04;
const SIDE_AT_ARMREST = 7; // (the side's point at about the armrests' height)

/** Where the driver sits, in the car's own frame (life-size metres): the hips on the cushion, right-hand drive. */
export const SEAT = { x: 0.36, y: 0.48, z: 0.2 };

/** A rounded block: a superellipsoid `w` x `h` x `d`, `e` how square (0 a box, 1 an ellipsoid). */
function blob(w: number, h: number, d: number, e = 0.3, ws = 10, hs = 6): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, ws, hs);
  g.deleteAttribute("uv");
  const p = g.getAttribute("position");
  const f = (v: number, half: number) => Math.sign(v) * Math.pow(Math.abs(v), e) * half;
  for (let k = 0; k < p.count; k++) p.setXYZ(k, f(p.getX(k), w / 2), f(p.getY(k), h / 2), f(p.getZ(k), d / 2));
  g.computeVertexNormals();
  return g;
}

const place = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
  return g;
};
const plain = (g: THREE.BufferGeometry) => {
  g.deleteAttribute("uv");
  return g;
};
/** A cylinder from a to b. */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, segs = 8): THREE.BufferGeometry {
  const g = plain(new THREE.CylinderGeometry(r, r, a.distanceTo(b), segs));
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
/** Its faces turned the other way (seen from inside). */
function inside(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const i = g.getIndex()!;
  for (let k = 0; k < i.count; k += 3) {
    const a = i.getX(k + 1);
    i.setX(k + 1, i.getX(k + 2));
    i.setX(k + 2, a);
  }
  const n = g.getAttribute("normal");
  for (let k = 0; k < n.count; k++) n.setXYZ(k, -n.getX(k), -n.getY(k), -n.getZ(k));
  return g;
}

type Part = { name: string; build: (b: Builder) => void };

/** The cabin's shell: the floor and door cards (the body's inside), their tops up to the glass, the ends closed. */
function cabin(b: Builder) {
  const g = lowerGrid();
  const [i0, i1] = rows(WS0, 1.6);
  b.colour.setHex(PLASTIC_SOFT);
  patch(b, g, i0, i1, 0, SHOULDER_K, -SKIN, { inward: true, walls: false });
  // the door cards' tops: up and in to just inside the glass's foot
  const top = (i: number) => g.at[i][SHOULDER_K].clone().addScaledVector(g.normal[i][SHOULDER_K], -SKIN);
  const sill = (i: number) => {
    const f = glassFoot(g.z[i]);
    return new THREE.Vector3(f.x - 0.025, f.y + 0.025, g.at[i][SHOULDER_K].z);
  };
  for (const s of [1, -1]) {
    const m = (p: THREE.Vector3) => new THREE.Vector3(p.x * s, p.y, p.z);
    for (let i = i0; i < i1; i++) b.flat([m(top(i)), m(top(i + 1)), m(sill(i + 1)), m(sill(i))], new THREE.Vector3(-s, 0.3, 0));
  }
  // the ends: the bulkhead under the dashboard, and behind the rear seat
  for (const [i, facing] of [[i0, 1], [i1, -1]] as const) {
    const half = [...g.at[i].slice(0, SHOULDER_K + 1).map((p, k) => p.clone().addScaledVector(g.normal[i][k], -SKIN)), sill(i)];
    const ring = [...half.slice(1).reverse().map((p) => new THREE.Vector3(-p.x, p.y, p.z)), ...half.slice(1)];
    b.fan(new THREE.Vector3(0, (half[0].y + half[half.length - 1].y) / 2, half[0].z), ring, new THREE.Vector3(0, 0, facing));
  }
  // armrests and handles on the four doors
  for (const s of [1, -1]) {
    for (const [z0, z1, handle] of [[-0.42, 0.22, -0.3], [0.56, 0.98, 0.62]]) {
      const zc = (z0 + z1) / 2;
      const [i] = rows(zc, zc + 1);
      const x = Math.abs(g.at[i][SIDE_AT_ARMREST].x) - SKIN - 0.035;
      b.colour.setHex(PLASTIC);
      b.add(place(blob(0.07, 0.05, z1 - z0, 0.35), s * x, 0.68, zc));
      b.colour.setHex(CHROME);
      b.add(place(blob(0.02, 0.025, 0.11, 0.4, 8, 6), s * (x + 0.012), 0.84, handle));
    }
  }
}

/** The headlining and the pillars' trim. */
function lining(b: Builder) {
  b.colour.setHex(LINING);
  headliningInto(b);
}

/** A front seat at x: cushion and bolsters, the back and its bolsters raked back, a headrest on two posts. */
function frontSeat(b: Builder, x: number) {
  const { y, z } = SEAT;
  const top = y - 0.04; // (the cushion gives: the hips a little into it)
  b.colour.setHex(PLASTIC);
  b.add(place(blob(0.4, 0.1, 0.42, 0.25, 8, 6), x, 0.32, z - 0.1));
  b.colour.setHex(FABRIC);
  b.add(place(blob(0.42, 0.11, 0.5), x, top - 0.055, z - 0.12));
  b.colour.setHex(FABRIC_DARK);
  for (const s of [-1, 1]) b.add(place(blob(0.08, 0.14, 0.48), x + s * 0.22, top - 0.045, z - 0.11));
  const rake = -0.2, back = new THREE.Vector3(x, top + 0.34, z + 0.25);
  b.colour.setHex(FABRIC);
  b.add(place(blob(0.42, 0.66, 0.12), back.x, back.y, back.z, rake));
  b.colour.setHex(FABRIC_DARK);
  for (const s of [-1, 1]) b.add(place(blob(0.08, 0.6, 0.17), x + s * 0.215, back.y - 0.02, back.z + 0.005, rake));
  // the headrest, up the back's rake
  const up = new THREE.Vector3(0, Math.cos(rake), -Math.sin(rake));
  const head = back.clone().addScaledVector(up, 0.47);
  b.colour.setHex(FABRIC);
  b.add(place(blob(0.26, 0.17, 0.09), head.x, head.y, head.z + 0.01, rake));
  b.colour.setHex(CHROME);
  for (const s of [-1, 1]) {
    const foot = back.clone().addScaledVector(up, 0.31).setX(x + s * 0.08);
    b.add(rod(foot, foot.clone().addScaledVector(up, 0.09), 0.007, 6));
  }
}

/** The rear bench: a cushion between the arches, its back raked, two headrests. */
function bench(b: Builder) {
  b.colour.setHex(FABRIC);
  b.add(place(blob(1.04, 0.13, 0.46), 0, 0.42, 0.93));
  const rake = -0.26;
  b.add(place(blob(1.04, 0.56, 0.12), 0, 0.76, 1.22, rake));
  b.colour.setHex(FABRIC_DARK);
  for (const s of [-1, 1]) b.add(place(blob(0.24, 0.15, 0.08), s * 0.34, 1.12, 1.33, rake));
  // the parcel shelf over the boot, from the bench's back to the hatch glass
  b.colour.setHex(PLASTIC);
  b.add(place(blob(1.3, 0.016, 0.34, 0.15, 8, 4), 0, 1.0, 1.5));
}

/** The dashboard across the car: its top under the windscreen, its face, the knee roll; binnacle, dials, vents. */
function dashboard(b: Builder) {
  // its side profile (z, y), extruded across
  const prof: [number, number][] = [[-0.7, 0.92], [-0.62, 0.98], [-0.56, 0.985], [-0.52, 0.955], [-0.52, 0.8], [-0.56, 0.665], [-0.64, 0.625], [-0.76, 0.625]];
  const W = 0.75;
  b.colour.setHex(PLASTIC_SOFT);
  const n = prof.length;
  const at = (k: number, x: number) => new THREE.Vector3(x, prof[k % n][1], prof[k % n][0]);
  for (let k = 0; k < n; k++) {
    const a = at(k, -W), c = at(k + 1, W);
    const out = new THREE.Vector3(0, (prof[k][1] + prof[(k + 1) % n][1]) / 2 - 0.8, (prof[k][0] + prof[(k + 1) % n][0]) / 2 + 0.6);
    b.flat([a, at(k + 1, -W), c, at(k, W)], out);
  }
  for (const s of [-1, 1]) b.fan(new THREE.Vector3(s * W, 0.8, -0.6), [...prof.keys(), 0].map((k) => at(k, s * W)), new THREE.Vector3(s, 0, 0));
  // the binnacle's hood over the dials, before the driver
  const hood = plain(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 12, 1, true, -Math.PI / 2, Math.PI)).rotateX(Math.PI / 2).rotateZ(Math.PI / 2);
  b.colour.setHex(PLASTIC);
  b.add(hood.clone().scale(1, 0.55, 1).translate(SEAT.x, 0.945, -0.5));
  b.add(inside(hood.clone().scale(0.95, 0.5, 1)).translate(SEAT.x, 0.945, -0.5));
  // two dials in it, standing a centimetre off the dash's face, each with a ring and a needle
  for (const s of [-1, 1]) {
    const x = SEAT.x + s * 0.07;
    b.colour.setHex(DIAL);
    b.add(plain(new THREE.CircleGeometry(0.052, 16)).translate(x, 0.89, -0.51));
    b.colour.setHex(CHROME);
    b.add(plain(new THREE.RingGeometry(0.048, 0.056, 16)).translate(x, 0.89, -0.5));
    b.colour.setHex(NEEDLE);
    b.add(place(plain(new THREE.PlaneGeometry(0.004, 0.04)), x, 0.89, -0.499, 0, 0, s * 0.9));
  }
  // vents: two in the middle, one at each end; the radio under the middle's
  b.colour.setHex(DIAL);
  for (const x of [-0.1, 0.1, -0.64, 0.64]) b.add(place(blob(0.1, 0.05, 0.03, 0.2, 8, 4), x, 0.9, -0.52));
  b.colour.setHex(PLASTIC);
  for (const x of [-0.1, 0.1, -0.64, 0.64]) for (const dy of [-0.012, 0.0, 0.012]) b.add(place(plain(new THREE.BoxGeometry(0.09, 0.004, 0.01)), x, 0.9 + dy, -0.497));
  b.colour.setHex(DIAL);
  b.add(place(blob(0.2, 0.06, 0.03, 0.2, 8, 4), 0, 0.835, -0.52));
  // the centre console down to the floor, an armrest between the seats, the gear lever
  b.colour.setHex(PLASTIC_SOFT);
  b.add(place(blob(0.17, 0.32, 0.36, 0.25), 0, 0.43, -0.6));
  b.add(place(blob(0.16, 0.2, 0.56, 0.25), 0, 0.37, -0.15));
  b.colour.setHex(PLASTIC);
  b.add(place(blob(0.15, 0.08, 0.3, 0.3), 0, 0.53, 0.25));
  b.add(plain(new THREE.ConeGeometry(0.045, 0.06, 10)).translate(0, 0.5, -0.25));
  b.add(rod(new THREE.Vector3(0, 0.5, -0.25), new THREE.Vector3(0, 0.62, -0.27), 0.008, 6));
  b.colour.setHex(CHROME);
  b.add(plain(new THREE.SphereGeometry(0.026, 10, 6)).translate(0, 0.635, -0.272));
}

/** The steering wheel (rim, three spokes, hub) on its column, raked back to the driver. */
export const WHEEL_AT = new THREE.Vector3(SEAT.x, 0.84, -0.42);
const WHEEL_RAKE = 0.45; // radians back from upright
function steering(b: Builder) {
  const m = new THREE.Matrix4().compose(WHEEL_AT, new THREE.Quaternion().setFromEuler(new THREE.Euler(-WHEEL_RAKE, 0, 0)), new THREE.Vector3(1, 1, 1));
  const w = new Builder();
  w.colour.setHex(PLASTIC);
  w.add(plain(new THREE.TorusGeometry(0.19, 0.017, 6, 22)));
  for (const a of [0, (2 * Math.PI) / 3 + 0.3, -(2 * Math.PI) / 3 - 0.3])
    w.add(place(plain(new THREE.BoxGeometry(0.17, 0.035, 0.016)), Math.cos(a - Math.PI / 2) * 0.1, Math.sin(a - Math.PI / 2) * 0.1 - 0.0, -0.01, 0, 0, a - Math.PI / 2));
  w.add(plain(new THREE.CylinderGeometry(0.055, 0.06, 0.05, 14)).rotateX(Math.PI / 2).translate(0, 0, -0.02));
  w.colour.setHex(PLASTIC_SOFT);
  // the column, into the dashboard
  w.add(rod(new THREE.Vector3(0, 0, -0.04), new THREE.Vector3(0, 0, -0.26), 0.035, 10));
  b.add(w.geometry(true).applyMatrix4(m));
}

/** The pedals (clutch, brake, accelerator), hung from under the dashboard. */
function pedals(b: Builder) {
  b.colour.setHex(PLASTIC);
  for (const [x, w, h] of [[SEAT.x - 0.13, 0.07, 0.07], [SEAT.x - 0.01, 0.08, 0.07], [SEAT.x + 0.13, 0.05, 0.11]]) {
    b.add(place(plain(new THREE.BoxGeometry(w, h, 0.015)), x, 0.36, -0.73, -0.35));
    b.add(rod(new THREE.Vector3(x, 0.39, -0.74), new THREE.Vector3(x, 0.6, -0.68), 0.008, 5));
  }
}

const PARTS: Part[] = [
  { name: "cabin", build: cabin },
  { name: "headlining", build: lining },
  { name: "seats", build: (b) => (frontSeat(b, SEAT.x), frontSeat(b, -SEAT.x), bench(b)) },
  { name: "dashboard", build: dashboard },
  { name: "steering", build: steering },
  { name: "pedals", build: pedals },
];

/** The inside, each part one mesh in its vertices' colours. */
export function buildInterior(): THREE.Group {
  const group = new THREE.Group();
  group.name = "interior";
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  for (const p of PARTS) {
    const b = new Builder();
    p.build(b);
    const m = new THREE.Mesh(b.geometry(true), material);
    m.name = p.name;
    group.add(m);
  }
  return group;
}

