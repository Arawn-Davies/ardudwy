import { closeDetail } from "../render/closeDetail";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { TRACK, WHEELBASE } from "./car";
import { SEATED_DROP } from "../npc/human";
import { buildNitroFlames } from "./nitroFx";
import { BODY_HALF_LENGTH, Builder, END, SIDE_K, SHOULDER_K, bodyGeometry, glassGeometry, inAt, lowerGrid, patch } from "./carShape";
import { SEAT, buildInterior } from "./carInterior";

// The hatchback, life-size: a Micra's 3.8 x 1.67 x 1.5 m. The body and the glasshouse are lofted surfaces
// (carShape.ts); the lamps, grille and bumpers are cut from the same surface and stood off it; the inside is its
// own (carInterior.ts). Its origin on the ground under the middle of the car, its nose along -Z.

const TYRE = 0.29; // the tyres' radius (life size: a 175/65 R14)
const TYRE_WIDTH = 0.175;
const RIM = 0.178; // a 14 in wheel
/** How far the bumpers, number plates and lamps each stand off the face behind them (in that face, the two fought). */
const BUMPER = 0.015, PLATE = 0.015, LAMP = 0.01;

/**
 * The hatchback's bodywork, one geometry: a lofted body with rounded shoulders, a sloped bonnet, wheel arches and
 * rounded ends, hollow over the cabin, and its pillars and roof in the glasshouse's surface.
 * (The traffic's cars are the same, scaled: npc/trafficSystem.ts.)
 */
export function carBodyGeometry(): THREE.BufferGeometry {
  return bodyGeometry();
}

/** The hatchback's glass, one geometry: the windscreen raked back from the scuttle, the doors' windows, the hatch's. */
export function carGlassGeometry(): THREE.BufferGeometry {
  return glassGeometry();
}

/** Where the driver sits, in the car's own frame (life-size metres): the cushion's top under the hips, right-hand
 * drive. A seated figure goes SEATED_DROP (npc/human.ts) under it. */
export const DRIVER_SEAT = { ...SEAT };

/** Where a seated driver figure goes in a car of this kind's `scale` (carKinds.ts): its hips on the cushion. */
export function driverPlace(scale: [number, number, number]): [number, number, number] {
  return [DRIVER_SEAT.x * scale[0], DRIVER_SEAT.y * scale[1] - SEATED_DROP, DRIVER_SEAT.z * scale[2]];
}

/** The rows of the body's grid (its stations) in the nose's (the tail's) rounding, drawn in to between `from` and `to`
 * of the full width (carShape.ts inAt: 0 at the very end, 1 where the rounding starts). */
function endRows(nose: boolean, from: number, to: number): [number, number] {
  const z = lowerGrid().z;
  const ks = z.map((_, i) => i).filter((i) => (nose ? z[i] < 0 : z[i] > 0) && Math.abs(z[i]) >= END - 1e-9 && inAt(z[i]) >= from - 1e-6 && inAt(z[i]) <= to + 1e-6);
  return [Math.min(...ks), Math.max(...ks)];
}

/** A part cut from the body's surface (rows i0..i1, columns k0..k1, both sides), stood `off` out from it. */
function cut(i0: number, i1: number, k0: number, k1: number, off: number): THREE.BufferGeometry {
  const b = new Builder();
  patch(b, lowerGrid(), i0, i1, k0, k1, off);
  return b.geometry();
}

/** Its faces turned the other way (to be seen from inside). */
function turned(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const idx = g.getIndex()!;
  for (let k = 0; k < idx.count; k += 3) {
    const a = idx.getX(k + 1);
    idx.setX(k + 1, idx.getX(k + 2));
    idx.setX(k + 2, a);
  }
  const n = g.getAttribute("normal");
  for (let k = 0; k < n.count; k++) n.setXYZ(k, -n.getX(k), -n.getY(k), -n.getZ(k));
  return g;
}

/** A wheel's tyre, its axle along x: a lathed, round-shouldered section; and the dark of the brake behind the spokes. */
function tyreGeometry(): THREE.BufferGeometry {
  const w = TYRE_WIDTH / 2;
  const prof = [[RIM + 0.004, -w + 0.01], [0.22, -w + 0.001], [0.262, -w], [0.281, -w + 0.012], [TYRE, -w + 0.035], [TYRE, w - 0.035], [0.281, w - 0.012], [0.262, w], [0.22, w - 0.001], [RIM + 0.004, w - 0.01]];
  const t = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 24);
  t.rotateZ(-Math.PI / 2);
  const b = new Builder();
  b.add(t);
  b.add(new THREE.CircleGeometry(RIM, 18).rotateY(Math.PI / 2).translate(-0.03, 0, 0));
  return b.geometry();
}

/** A wheel's rim, its face to +x: a lip, five spokes dished out to the hub, the barrel inside the tyre. */
function rimGeometry(): THREE.BufferGeometry {
  const b = new Builder();
  const face = 0.055; // (the lip, 3 cm in from the tyre's wall)
  b.add(new THREE.RingGeometry(RIM - 0.022, RIM + 0.004, 24).rotateY(Math.PI / 2).translate(face, 0, 0));
  b.add(turned(new THREE.CylinderGeometry(RIM - 0.004, RIM - 0.004, 0.08, 24, 1, true).rotateZ(Math.PI / 2).translate(face - 0.045, 0, 0)));
  for (let s = 0; s < 5; s++) {
    const a = (s / 5) * Math.PI * 2;
    b.add(new THREE.CylinderGeometry(0.008, 0.009, 0.006, 6).rotateZ(Math.PI / 2)
      .translate(face + 0.041, 0.035 * Math.cos(a), 0.035 * Math.sin(a)));
    const dir = new THREE.Vector3(0, Math.cos(a), Math.sin(a)), across = new THREE.Vector3(0, -Math.sin(a), Math.cos(a));
    // each a tapered bar, the hub's end further out: [hub, lip] x [one edge, the other] x [front, back]
    const P = (o: number, sd: number, back: number) => {
      const [r, half, x] = o ? [RIM - 0.024, 0.03, face + 0.004] : [0.045, 0.02, face + 0.022];
      return new THREE.Vector3(x - back * 0.02, 0, 0).addScaledVector(dir, r).addScaledVector(across, sd * half);
    };
    const centre = new THREE.Vector3(face - 0.01, 0, 0).addScaledVector(dir, 0.1);
    const quad = (q: THREE.Vector3[]) => b.flat(q, q[0].clone().add(q[2]).multiplyScalar(0.5).sub(centre));
    quad([P(0, -1, 0), P(1, -1, 0), P(1, 1, 0), P(0, 1, 0)]);
    quad([P(0, -1, 0), P(0, -1, 1), P(1, -1, 1), P(1, -1, 0)]);
    quad([P(0, 1, 0), P(1, 1, 0), P(1, 1, 1), P(0, 1, 1)]);
  }
  b.add(new THREE.CylinderGeometry(0.052, 0.056, 0.03, 16).rotateZ(-Math.PI / 2).translate(face + 0.025, 0, 0));
  return b.geometry();
}

/** A rounded block, a superellipsoid `w` x `h` x `d`. */
function blob(w: number, h: number, d: number, e = 0.35, segments = 12): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, segments, Math.ceil(segments * 2 / 3));
  const p = g.getAttribute("position");
  const f = (v: number, half: number) => Math.sign(v) * Math.pow(Math.abs(v), e) * half;
  for (let k = 0; k < p.count; k++) p.setXYZ(k, f(p.getX(k), w / 2), f(p.getY(k), h / 2), f(p.getZ(k), d / 2));
  g.computeVertexNormals();
  return g;
}

export function buildCarMesh(): THREE.Group {
  const root = new THREE.Group();
  root.name = "car";
  root.rotation.order = "YXZ";
  // the bodywork, in a group of its own so it can be sized for the kind of car (setCarShape)
  const car = new THREE.Group();
  car.name = "shell";
  root.add(car);
  const paint = new THREE.MeshStandardMaterial({ color: 0xb4202a, roughness: 0.35, metalness: 0.35 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fb8c4, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.3, depthWrite: false });
  const trim = new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: 0.7 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x121315, roughness: 0.95 });
  closeDetail(rubber, "rubber");
  closeDetail(paint, "paint");
  const silver = new THREE.MeshStandardMaterial({ color: 0xc4c8cc, roughness: 0.3, metalness: 0.8 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xe8ecef, emissive: 0x605a40, roughness: 0.1, metalness: 0.3 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x6a0306, emissive: 0x3a0000, roughness: 0.15, metalness: 0.2 });
  closeDetail(lamp, "lens");
  closeDetail(tail, "lens");
  const plate = new THREE.MeshStandardMaterial({ color: 0xcdcfc8, roughness: 0.6 });
  const plateRear = new THREE.MeshStandardMaterial({ color: 0xf2d230, roughness: 0.6 });
  const mirrorGlass = new THREE.MeshStandardMaterial({ color: 0x8a96a0, roughness: 0.05, metalness: 0.9 });

  const aero = new THREE.Mesh(mergeGeometries([
    new THREE.BoxGeometry(1.84,0.042,0.23).translate(0,1.44,1.81),
    new THREE.BoxGeometry(1.72,0.048,0.32).translate(0,0.17,-1.89),
    ...[-1,1].map(s=>new THREE.BoxGeometry(0.045,0.58,0.102).translate(s*0.53,1.15,1.76)),
  ]),trim);
  aero.name = "raceAero";
  aero.visible = false;
  car.add(aero);
  const body = new THREE.Mesh(carBodyGeometry(), paint);
  body.name = "body";
  car.add(body);
  const cabin = new THREE.Mesh(carGlassGeometry(), glass);
  cabin.name = "glass";
  cabin.renderOrder = 1; // drawn after what is inside it
  car.add(cabin);
  car.add(buildInterior());

  // the bumpers: bands round the body's ends from the arches, stood off it, dark valances under them
  const grid = lowerGrid();
  const last = grid.z.length - 1;
  const [, frontEnd] = endRows(true, 0, 1);
  const [rearStart] = endRows(false, 0, 1);
  const bumpers = new THREE.Group();
  bumpers.name = "bumpers";
  const front = new THREE.Mesh(cut(0, frontEnd, SIDE_K + 1, SIDE_K + 5, BUMPER), paint);
  front.name = "bumper:front";
  const rear = new THREE.Mesh(cut(rearStart, last, SIDE_K + 1, SIDE_K + 5, BUMPER), paint);
  rear.name = "bumper:rear";
  bumpers.add(front, rear);
  car.add(bumpers);
  const b = new Builder();
  patch(b, grid, 0, frontEnd, SIDE_K, SIDE_K + 1, LAMP);
  patch(b, grid, rearStart, last, SIDE_K, SIDE_K + 1, LAMP);
  const valance = new THREE.Mesh(b.geometry(), trim);
  valance.name = "valances";
  car.add(valance);
  // the wheel arches' liners, dark, a centimetre off the wells' walls and ceilings
  const liners = new Builder();
  for (const c of [-WHEELBASE / 2, WHEELBASE / 2]) {
    const ks = grid.z.map((_, i) => i).filter((i) => Math.abs(grid.z[i] - c) <= 0.37 + 1e-6);
    patch(liners, grid, Math.min(...ks) + 1, Math.max(...ks) - 1, 1, SIDE_K, LAMP, { walls: false }); // (not its ends: the body's own faces there)
  }
  const liner = new THREE.Mesh(liners.geometry(), trim);
  liner.name = "liners";
  car.add(liner);
  // the grille over the front bumper; the headlamps round the nose's corners under the bonnet's edge; the tail
  // lamps up the back's corners: each cut from the body's surface, stood a centimetre off it
  const [g0, g1] = endRows(true, 0, 0.42);
  const grille = new THREE.Mesh(cut(g0, g1, SIDE_K + 5, SIDE_K + 7, LAMP), trim);
  grille.name = "grille";
  car.add(grille);
  const [h0, h1] = endRows(true, 0.42, 0.95);
  const headlights = new THREE.Group();
  headlights.name = "headlights";
  const head = new THREE.Mesh(cut(h0, h1, SIDE_K + 6, SHOULDER_K + 1, LAMP), lamp);
  head.name = "headlamps";
  headlights.add(head);
  car.add(headlights);
  const [t0, t1] = endRows(false, 0.62, 0.99);
  const taillights = new THREE.Group();
  taillights.name = "taillights";
  const tl = new THREE.Mesh(cut(t0, t1, SIDE_K + 5, SHOULDER_K, LAMP), tail);
  tl.name = "taillamps";
  taillights.add(tl);
  car.add(taillights);
  // number plates, white at the front and yellow at the back, each standing PLATE proud of its bumper
  const fittings: THREE.BufferGeometry[] = [];
  const plates = new THREE.Group();
  plates.name = "plates";
  for (const [bumper, m, y, s] of [[front, plate, 0.385, -1], [rear, plateRear, 0.44, 1]] as const) {
    bumper.geometry.computeBoundingBox();
    const face = s < 0 ? bumper.geometry.boundingBox!.min.z : bumper.geometry.boundingBox!.max.z;
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.111, PLATE), m);
    p.position.set(0, y, face + (s * PLATE) / 2);
    plates.add(p);
    // A fictional showroom plate. Keep its lettering and surround in
    // the same opaque trim draw as the handles and exhausts.
    const ink = face + s * (PLATE + .004);
    const stroke = (x:number, dy:number, w:number, h:number, tilt=0) => {
      const g = new THREE.PlaneGeometry(w,h).rotateZ(tilt);
      if (s < 0) g.rotateY(Math.PI);
      fittings.push(g.translate(x*s,y+dy,ink));
    };
    for (const sign of [-1,1]) {
      stroke(0,sign*.053,.52,.005);
      stroke(sign*.257,0,.006,.102);
    }
    for (const [i,letter] of [..."ANNWN"].entries()) {
      const x=(i-2)*.071;
      for(const sign of [-1,1]) {
        if(letter==="A") stroke(x+sign*.013,0,.01,.078,sign*.31);
        else if(letter==="W") {
          stroke(x+sign*.022,0,.009,.075,sign*-.17);
          stroke(x+sign*.008,-.01,.009,.055,sign*.28);
        } else stroke(x+sign*.021,0,.01,.074);
      }
      if(letter==="A") stroke(x,-.009,.03,.009);
      if(letter==="N") stroke(x,0,.01,.081,.52);
    }
  }
  car.add(plates);
  // the door mirrors, on stalks off the doors at the A pillars' feet, their glass facing back
  const mirrors = new THREE.Group();
  mirrors.name = "mirrors";
  const housing = blob(0.13, 0.09, 0.08);
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(housing, paint);
    m.position.set(s * 0.89, 1.0, -0.66);
    m.rotation.y = s * 0.12;
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.025, 0.05), trim);
    stalk.position.set(s * 0.81, 0.975, -0.68);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(0.105, 0.065), mirrorGlass);
    g.position.set(0, 0, 0.05);
    m.add(g);
    mirrors.add(m, stalk);
  }
  car.add(mirrors);

  // Recesses, sill strips, handles and exhaust outlets share one draw.
  for (const side of [-1, 1]) {
    for (const z of [0.22, 0.91]) {
      fittings.push(blob(0.036, 0.043, 0.165, 0.4, 6).translate(0.827 * side, 0.816, z));
      fittings.push(blob(0.042, 0.022, 0.13, 0.4, 6).translate(0.844 * side, 0.821, z));
    }
    fittings.push(new THREE.BoxGeometry(0.042, 0.048, 1.675).translate(0.79 * side, 0.277, 0));
    fittings.push(new THREE.CylinderGeometry(0.047, 0.047, 0.185, 14).rotateX(Math.PI / 2).translate(0.4 * side, 0.25, 1.817));
  }
  const fittingsMesh = new THREE.Mesh(mergeGeometries(fittings), trim);
  fittingsMesh.name = "bodyTrim";
  car.add(fittingsMesh);

  // nitrous: flames from the twin exhausts under the back bumper (nitroFx.ts)
  car.add(buildNitroFlames([[-0.4, 0.25, BODY_HALF_LENGTH + 0.02], [0.4, 0.25, BODY_HALF_LENGTH + 0.02]]));

  // the wheels: a tyre with a five-spoke rim in it, each rim's face outward
  const tyre = tyreGeometry(), rim = rimGeometry();
  const wheels: THREE.Mesh[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const w = new THREE.Mesh(tyre, rubber);
      w.name = "tyre";
      w.position.set((sx * TRACK) / 2, TYRE, (sz * WHEELBASE) / 2);
      w.rotation.y = sx > 0 ? 0 : Math.PI;
      const r = new THREE.Mesh(rim, silver);
      r.name = `rim:${sx > 0 ? "right" : "left"}:${sz > 0 ? "rear" : "front"}`;
      r.position.copy(w.position);
      r.rotation.copy(w.rotation);
      car.add(w, r);
      wheels.push(w, r);
    }
  }
  wheelSets.set(root, { wheels, roll: 0, car });
  return root;
}

const wheelSets = new WeakMap<THREE.Group, { wheels: THREE.Mesh[]; roll: number; car: THREE.Group }>();

/** Wheel rotations in the shell's frame. The offside wheel is mirrored by a half turn. */
export function turnCarWheels(root: THREE.Group, metres: number, steer: number) {
  const set = wheelSets.get(root);
  if (!set) return;
  set.roll = (set.roll - metres / (TYRE * set.car.scale.y)) % (2 * Math.PI);
  for (const wheel of set.wheels) {
    const right = wheel.position.x > 0;
    const heading = wheel.position.z < 0 ? steer : 0;
    wheel.rotation.set(right ? set.roll : -set.roll, heading + (right ? 0 : Math.PI), 0, "YXZ");
  }
}

/** Size the car's body for its kind (a hatchback as built; an SUV bigger all round). */
export function setCarShape(root: THREE.Object3D, scale: [number, number, number]): void {
  const aero = root.getObjectByName("raceAero");
  if (aero) aero.visible = scale[1]<1;
  root.getObjectByName("shell")?.scale.set(...scale);
}

/** Repaint the car's bodywork (its bumpers and mirrors share the body's paint). */
export function setCarPaint(root: THREE.Object3D, colour: number): void {
  const body = root.getObjectByName("body") as THREE.Mesh | undefined;
  (body?.material as THREE.MeshStandardMaterial | undefined)?.color.setHex(colour);
}
