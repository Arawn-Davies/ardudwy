import * as THREE from "three";
import { TRACK, WHEELBASE } from "./car";
import { SEATED_DROP } from "../npc/human";
import { buildNitroFlames } from "./nitroFx";

// The shapes below are drawn to a 2.93 x 1.28 x 1.45 m design and stretched to life size (LIFE): a Micra's 3.8 x
// 1.67 x 1.5 m. The wheels and everything inside are in life-size metres, for life-size people.
const LENGTH = 2.93;
const WIDTH = 1.28;
const HALF = LENGTH / 2;
const LIFE = new THREE.Vector3(1.67 / WIDTH, 1.5 / 1.45, 3.8 / LENGTH);
const TYRE = 0.29; // the tyres' radius (life size: a 175/65 R14)
const TYRE_WIDTH = 0.175;
const ARCH = 0.33; // the wheel arches' radius, round them (in the design's metres)
const BEVEL = 0.05; // the body's rounded edge
const IN = HALF - BEVEL; // the body's profile's ends, inside its rounded edge

/**
 * A side profile (z along the car, nose at -z; y up) as a shape to extrude across the car's width: the shape's
 * x is the car's -z (so the nose is at the shape's +x end), its y the height.
 */
function profile(points: [number, number][], arches = false): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-points[0][0], points[0][1]);
  for (const [z, y] of points.slice(1)) s.lineTo(-z, y);
  if (arches) {
    // along the sill from the back to the front, round each wheel's arch (above its axle, at its height)
    // (the axles where the life-size wheels are, in the design's metres)
    const axle = WHEELBASE / 2 / LIFE.z, hub = TYRE / LIFE.y;
    s.lineTo(-(axle + ARCH), 0.18);
    s.absarc(-axle, hub, ARCH, Math.PI + 0.2, -0.2, true);
    s.lineTo(axle - ARCH, 0.18);
    s.absarc(axle, hub, ARCH, Math.PI + 0.2, -0.2, true);
  }
  s.closePath();
  return s;
}

/** `shape` extruded `width` across, centred on x 0, with a rounded edge `bevel`. */
function across(shape: THREE.Shape, width: number, bevel: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
  // (extruded along +z: turn it so the extrusion runs across the car (x) and the shape's x along its length (-z))
  g.rotateY(Math.PI / 2);
  g.translate(-(width - bevel * 2) / 2, 0, 0);
  g.computeVertexNormals();
  return g;
}

/** `g` (unindexed) without the triangles `drop` picks, by their middle and which way they face. */
function withoutFaces(g: THREE.BufferGeometry, drop: (mid: THREE.Vector3, normal: THREE.Vector3) => boolean): THREE.BufferGeometry {
  const src = g.index ? g.toNonIndexed() : g;
  const pos = src.attributes.position;
  const keep: number[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), mid = new THREE.Vector3(), n = new THREE.Vector3();
  for (let t = 0; t < pos.count; t += 3) {
    a.fromBufferAttribute(pos, t), b.fromBufferAttribute(pos, t + 1), c.fromBufferAttribute(pos, t + 2);
    mid.copy(a).add(b).add(c).divideScalar(3);
    n.subVectors(b, a).cross(c.clone().sub(a)).normalize(); // (counter-clockwise: out of the front face)
    if (!drop(mid, n)) keep.push(t, t + 1, t + 2);
  }
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(src.attributes)) {
    const at = src.attributes[name];
    const arr = new Float32Array(keep.length * at.itemSize);
    keep.forEach((v, k) => { for (let i = 0; i < at.itemSize; i++) arr[k * at.itemSize + i] = at.array[v * at.itemSize + i]; });
    out.setAttribute(name, new THREE.BufferAttribute(arr, at.itemSize));
  }
  return out;
}

/** The glass's sides, out to the doors' (2 cm in from the body's): the frame laid on them. */
const GLASS_HALF = WIDTH / 2 - 0.02;

/** The cabin's open top, in life-size metres: from the windscreen's foot to behind the rear seat, along the car. */
const CABIN = { front: -0.62 * LIFE.z, back: 1.02 * LIFE.z + 0.01 };

/**
 * The hatchback's body, its side profile extruded: from the front bumper's foot up over the bonnet to the
 * windscreen's foot, along the waist to the hatch, down the back; along the sill round the wheels' arches.
 * (The traffic's cars are the same, scaled: npc/trafficSystem.ts.)
 */
export function carBodyGeometry(): THREE.BufferGeometry {
  // (inset by the rounded edge, BEVEL, which the extrusion adds back all round)
  const pts: [number, number][] = [
    [-IN, 0.24],
    [-IN, 0.58],
    [-IN + 0.1, 0.7],
    [-0.62, 0.86],
    [0.6, 0.88],
    [IN - 0.44, 0.8],
    [IN - 0.04, 0.66],
    [IN, 0.5],
    [IN, 0.24],
  ];
  // (hollow: no top over the cabin, so through the windows you see its seats and who's in them, and the body's
  // inside, painted both sides, is the doors' and the floor's)
  const g = across(profile(pts, true), WIDTH, BEVEL).scale(LIFE.x, LIFE.y, LIFE.z);
  return withoutFaces(g, (mid, n) => n.y > 0.5 && mid.y > 0.75 && mid.z > CABIN.front && mid.z < CABIN.back);
}

/** The hatchback's glass: the windscreen raked back from the scuttle, the roof, the hatch's glass sloping down. */
export function carGlassGeometry(): THREE.BufferGeometry {
  // (its foot following the body's waist down at the back, under its top: no gap between them)
  const pts: [number, number][] = [
    [-0.62, 0.84],
    [-0.08, 1.4],
    [0.98, 1.43],
    [1.24, 0.9],
    [1.2, 0.68],
    [0.95, 0.76],
    [0.6, 0.84],
  ];
  // (no foot: it lay across the cabin at the waist)
  return withoutFaces(across(profile(pts), GLASS_HALF * 2, 0).scale(LIFE.x, LIFE.y, LIFE.z), (_, n) => n.y < -0.5);
}

/**
 * An unbranded hatchback, modelled: its side profile extruded (a sloped bonnet, a raked windscreen, a rounded
 * hatch, arches over the wheels), a glasshouse with its pillars, bumpers and grille, lights front and back,
 * mirrors, plates, and wheels with rims; seats and a wheel inside. 2.93 m long, 1.28 m wide, 1.45 m tall. Its
 * origin on the ground under the middle of the car, its nose along -Z.
 */
/** Where the driver sits, in the car's own frame (life-size metres): the cushion's top under the hips, right-hand
 * drive. A seated figure goes SEATED_DROP (npc/human.ts) under it. */
export const DRIVER_SEAT = { x: 0.36, y: 0.5, z: 0.2 };

/** Where a seated driver figure goes in a car of this kind's `scale` (carKinds.ts): its hips on the cushion. */
export function driverPlace(scale: [number, number, number]): [number, number, number] {
  return [DRIVER_SEAT.x * scale[0], DRIVER_SEAT.y * scale[1] - SEATED_DROP, DRIVER_SEAT.z * scale[2]];
}

export function buildCarMesh(): THREE.Group {
  const root = new THREE.Group();
  root.name = "car";
  root.rotation.order = "YXZ";
  // the bodywork, in a group of its own so it can be sized for the kind of car (setCarShape)
  const car = new THREE.Group();
  car.name = "shell";
  root.add(car);
  const paint = new THREE.MeshStandardMaterial({ color: 0xb4202a, roughness: 0.35, metalness: 0.35, side: THREE.DoubleSide }); // (the hollow body's inside too)
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fb8c4, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.35, depthWrite: false });
  const trim = new THREE.MeshStandardMaterial({ color: 0x202226, roughness: 0.8 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x121315, roughness: 0.95 });
  const silver = new THREE.MeshStandardMaterial({ color: 0xc4c8cc, roughness: 0.3, metalness: 0.8 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0x605a40, roughness: 0.1 });
  const tail = new THREE.MeshStandardMaterial({ color: 0xb01010, emissive: 0x400404, roughness: 0.2 });
  const plate = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.6 });
  const plateRear = new THREE.MeshStandardMaterial({ color: 0xf2d230, roughness: 0.6 });

  const body = new THREE.Mesh(carBodyGeometry(), paint);
  body.name = "body";
  car.add(body); // (first: setCarPaint's)
  // the glasshouse: the windscreen raked back from the scuttle, the roof, the hatch's glass sloping down
  const cabin = new THREE.Mesh(carGlassGeometry(), glass);
  cabin.name = "glass";
  cabin.renderOrder = 1; // drawn after what is inside it
  car.add(cabin);
  // the trim outside, drawn to the design and stretched with the body to life size
  const outside = new THREE.Group();
  outside.name = "outside";
  outside.scale.copy(LIFE);
  car.add(outside);
  // the frame, laid on the glass: each piece a strip along one of its edges (z, y from a to b), `thick` deep and
  // `across` wide, its outer face 1 cm proud of the glass (inset: drawn in towards the glasshouse's middle)
  const MIDDLE = new THREE.Vector2(0.45, 1.1); // (z, y: inside the glasshouse)
  const strip = (z0: number, y0: number, z1: number, y1: number, x: number, across: number, thick: number, inset = true, past = thick) => {
    const a = new THREE.Vector3(0, y0, z0), b = new THREE.Vector3(0, y1, z1);
    const g = new THREE.BoxGeometry(across, thick, a.distanceTo(b) + past); // (`past` its ends: over the joins)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.clone().sub(a).normalize()));
    const mid = a.clone().add(b).multiplyScalar(0.5);
    if (inset) {
      // (in from the edge, square to it, towards the middle: all but 1 cm of it inside the glass's line)
      const along = new THREE.Vector2(z1 - z0, y1 - y0).normalize();
      let n = new THREE.Vector2(-along.y, along.x);
      if (n.dot(new THREE.Vector2(MIDDLE.x - mid.z, MIDDLE.y - mid.y)) < 0) n = n.negate();
      mid.z += n.x * (thick / 2 - 0.01), mid.y += n.y * (thick / 2 - 0.01);
    }
    const m = new THREE.Mesh(g, paint);
    m.position.set(x, mid.y, mid.z);
    outside.add(m);
    return m;
  };
  // the roof: over the glass's top, from the windscreen's head to the hatch's, the full width of the frame
  strip(-0.08, 1.4, 0.98, 1.43, 0, GLASS_HALF * 2 + 0.04, 0.05).name = "roof"; // (1 cm past the pillars' sides)
  for (const s of [-1, 1]) {
    const x = s * (GLASS_HALF - 0.02); // (6 cm wide: its outer face 1 cm proud of the side glass)
    strip(-0.61, 0.86, -0.1, 1.38, x, 0.06, 0.08, true, 0); // (each ending under the roof) A, up the windscreen's side
    strip(0.38, 0.89, 0.38, 1.38, x, 0.06, 0.08, false, 0); // B (its foot in the door's top), upright, on the side glass
    strip(1.24, 0.9, 0.99, 1.4, x, 0.06, 0.08, true, 0); // C, up the hatch glass's side
    // the doors' tops along the waist, which the glass stands in (the body is open over the cabin)
    strip(-0.62, 0.86, 0.6, 0.88, s * (GLASS_HALF + 0.005), 0.05, 0.06, true, 0); // (end to end: not over each other)
    strip(0.6, 0.88, 1.02, 0.8, s * (GLASS_HALF + 0.01), 0.05, 0.06, true, 0); // (5 mm out: its sides not the front one's)
  }

  // bumpers and the grille
  const bumpers = new THREE.Group();
  bumpers.name = "bumpers";
  // (each 1 cm proud of the body's end: in its face, the two fought, flickering as the camera moved)
  for (const z of [-HALF + 0.04, HALF - 0.04]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(WIDTH + 0.02, 0.16, 0.1), trim);
    b.position.set(0, 0.3, z);
    bumpers.add(b);
  }
  outside.add(bumpers);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 0.03), trim);
  grille.name = "grille";
  grille.position.set(0, 0.5, -HALF - 0.005);
  outside.add(grille);
  // lights: headlamps either side of the grille, tail lamps up the back's corners
  const headlights = new THREE.Group();
  headlights.name = "headlights";
  const taillights = new THREE.Group();
  taillights.name = "taillights";
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.04), lamp);
    h.position.set(s * 0.44, 0.6, -HALF + 0.015); // (5 mm proud of the body's nose, not in its face)
    headlights.add(h);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.26, 0.04), tail);
    t.position.set(s * 0.54, 0.7, HALF - 0.02);
    taillights.add(t);
  }
  outside.add(headlights, taillights);
  // number plates, white at the front and yellow at the back, each standing 1 cm proud of its bumper (in the
  // bumper's own face, the two fought, flickering as the camera moved); the bumpers are 1 cm proud of the body
  const plates = new THREE.Group();
  plates.name = "plates";
  for (const [z, m] of [[-HALF - 0.015, plate], [HALF + 0.015, plateRear]] as const) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.11, 0.01), m);
    p.position.set(0, 0.32, z);
    plates.add(p);
  }
  outside.add(plates);
  // the door mirrors
  const mirrors = new THREE.Group();
  mirrors.name = "mirrors";
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 0.08), paint);
    m.position.set(s * (WIDTH / 2 + 0.02), 0.98, -0.5);
    mirrors.add(m);
  }
  outside.add(mirrors);

  // nitrous: flames from the twin exhausts under the back bumper (nitroFx.ts)
  const exhaust = (HALF + 0.02) * LIFE.z;
  car.add(buildNitroFlames([[-0.4, 0.25, exhaust], [0.4, 0.25, exhaust]]));
  // inside, in life-size metres for life-size people: the seats (the driver's on the right), the dashboard and the
  // wheel. The cushions' tops at DRIVER_SEAT's height, a seated 1.77 m driver's head under the roof.
  for (const side of [-1, 1]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.5), trim);
    seat.position.set(side * DRIVER_SEAT.x, DRIVER_SEAT.y - 0.06, DRIVER_SEAT.z - 0.05);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.1), trim);
    back.position.set(side * DRIVER_SEAT.x, DRIVER_SEAT.y + 0.31, DRIVER_SEAT.z + 0.27);
    car.add(seat, back);
  }
  const bench = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 0.45), trim);
  bench.position.set(0, DRIVER_SEAT.y - 0.04, 0.98);
  const benchBack = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.55, 0.1), trim);
  benchBack.position.set(0, DRIVER_SEAT.y + 0.3, 1.26);
  car.add(bench, benchBack);
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.18, 0.3), trim);
  dash.position.set(0, 0.89, -0.5);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.025, 8, 24), trim);
  wheel.position.set(DRIVER_SEAT.x, 1.0, -0.3);
  wheel.rotation.x = -1.1;
  car.add(dash, wheel);

  // the wheels: tyre, rim and hub
  const tyre = new THREE.CylinderGeometry(TYRE, TYRE, TYRE_WIDTH, 18).rotateZ(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(TYRE * 0.62, TYRE * 0.62, TYRE_WIDTH + 0.005, 12).rotateZ(Math.PI / 2);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const w = new THREE.Mesh(tyre, rubber);
      w.position.set((sx * TRACK) / 2, TYRE, (sz * WHEELBASE) / 2);
      const r = new THREE.Mesh(rim, silver);
      r.name = `rim:${sx > 0 ? "right" : "left"}:${sz > 0 ? "rear" : "front"}`;
      r.position.copy(w.position);
      car.add(w, r);
    }
  }
  return root;
}

/** Size the car's body for its kind (a hatchback as built; an SUV bigger all round). */
export function setCarShape(root: THREE.Object3D, scale: [number, number, number]): void {
  root.getObjectByName("shell")?.scale.set(...scale);
}

/** Repaint the car's bodywork. */
export function setCarPaint(root: THREE.Object3D, colour: number): void {
  const shell = root.getObjectByName("shell") as THREE.Group | undefined;
  const body = shell?.children[0] as THREE.Mesh | undefined;
  (body?.material as THREE.MeshStandardMaterial | undefined)?.color.setHex(colour);
}
