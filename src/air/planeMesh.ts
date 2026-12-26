import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three";
import { buildNitroFlames } from "../player/nitroFx";
import { AIRCRAFT, type AircraftKind } from "./types";

/**
 * A light aircraft's propeller turned on for `dt` seconds at `throttle` (0 to 1): idling over with the engine
 * on, a blur at full throttle; still with it off. Nothing for a jet.
 */
export function spinPropeller(plane: THREE.Object3D, throttle: number, dt: number): void {
  if (!("prop" in plane.userData)) plane.userData.prop = plane.getObjectByName("propeller") ?? false; // (looked for once: a jet has none)
  const prop = plane.userData.prop as THREE.Object3D | false;
  if (!prop || throttle <= 0) return;
  prop.rotation.z = (prop.rotation.z + (12 + 50 * throttle) * dt) % (Math.PI * 2);
}

/** Its gear shown down, or tucked away (`down` false). */
export function showGear(plane: THREE.Object3D, down: boolean): void {
  if (!("gearGroup" in plane.userData)) plane.userData.gearGroup = plane.getObjectByName("gear") ?? false;
  const g = plane.userData.gearGroup as THREE.Object3D | false;
  if (g) g.visible = down;
}

/** A jump jet's nozzles turned `down` (0 aft, 1 straight down); nothing for any other aircraft. */
export function swivelNozzles(plane: THREE.Object3D, down: number): void {
  if (!("nozzles" in plane.userData)) plane.userData.nozzles = plane.children.filter((o) => o.name === "nozzle");
  for (const n of plane.userData.nozzles as THREE.Object3D[]) n.rotation.x = down * Math.PI / 2;
}

/**
 * Each part a crash throws clear (PLANE_THROWN_OFF) with its geometry centred on its own mesh, the mesh moved to
 * where the part was: a wreck turns each about its own middle (wreck.ts), not about the aircraft's.
 */
function centreThrown(plane: THREE.Object3D): void {
  for (const o of plane.children) {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !PLANE_THROWN_OFF.includes(m.name)) continue;
    m.geometry.computeBoundingBox();
    const c = m.geometry.boundingBox!.getCenter(new THREE.Vector3());
    if (c.lengthSq() < 1e-6) continue;
    m.geometry = m.geometry.clone().translate(-c.x, -c.y, -c.z);
    // (where the centre was, in the plane: through the mesh's own turn)
    m.position.add(c.applyEuler(m.rotation));
  }
}

/** Parts a crash throws clear of the wreck. */
export const PLANE_THROWN_OFF = ["wing", "tailplane", "propeller", "engine"];

/**
 * A tube through elliptical sections along z, each (z, half-width, half-height, centre's y): a fuselage's
 * shape. Its ends closed. `around` points to each section.
 */
function loft(sections: [number, number, number, number][], around = 16): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  for (const [z, rx, ry, yc] of sections) {
    for (let k = 0; k < around; k++) {
      const a = (k / around) * Math.PI * 2;
      pos.push(Math.cos(a) * rx, yc + Math.sin(a) * ry, z);
    }
  }
  for (let s = 0; s + 1 < sections.length; s++) {
    for (let k = 0; k < around; k++) {
      const a = s * around + k, b = s * around + ((k + 1) % around), c = a + around, d = b + around;
      index.push(a, b, c, b, d, c); // (wound outwards)
    }
  }
  // the two ends, fanned from their middles
  for (const [s, flip] of [[0, true], [sections.length - 1, false]] as const) {
    const mid = pos.length / 3;
    const [z, , , yc] = sections[s];
    pos.push(0, yc, z);
    for (let k = 0; k < around; k++) {
      const a = s * around + k, b = s * around + ((k + 1) % around);
      if (flip) index.push(mid, b, a);
      else index.push(mid, a, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Loft a rounded leading edge and thin trailing edge between the
 * root and tip chords. Each section follows the sweep of its own wing. */
function plate(pts: [number, number][], thick: number, y: number): THREE.BufferGeometry {
  const profile = [[0,0], [0.035,0.27], [0.16,0.45], [0.31,0.5], [0.68,0.29], [1,0.035],
    [1,-0.035], [0.68,-0.21], [0.31,-0.35], [0.16,-0.34], [0.035,-0.2]];
  const vertices: number[] = [], indices: number[] = [];
  const n = profile.length;
  for (const [a, b, scale] of [[0,3,1], [1,2,0.48]]) {
    for (const [t, h] of profile) {
      const x = THREE.MathUtils.lerp(pts[a][0], pts[b][0], t);
      const z = THREE.MathUtils.lerp(pts[a][1], pts[b][1], t);
      vertices.push(x, y + h * thick * scale, z);
    }
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    indices.push(i, j, i + n, j, j + n, i + n);
  }
  for (let i = 1; i < n - 1; i++) indices.push(0, i + 1, i, n, n + i, n + i + 1);
  if (pts[1][0] < pts[0][0]) indices.reverse();
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** A small high-wing light aircraft, about 8 m long with an 11 m span, nose along -Z, its wheels 1.2 m below. */
export function buildPlaneMesh(kind: AircraftKind = "light"): THREE.Group {
  if (kind === "fighter" || kind === "jumpjet") return buildFastJetMesh(kind);
  if (kind !== "light") return buildJetMesh(kind);
  const plane = new THREE.Group();
  plane.name = "plane";
  plane.rotation.order = "YXZ";
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.45 });
  const red = new THREE.MeshStandardMaterial({ color: 0xb0222a, roughness: 0.45 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1c2733, roughness: 0.1, metalness: 0.4 });
  const black = new THREE.MeshStandardMaterial({ color: 0x151618, roughness: 0.8 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.35, metalness: 0.7 });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, name = "") => {
    const mesh = new THREE.Mesh(g, m);
    mesh.name = name;
    mesh.castShadow = true;
    plane.add(mesh);
    return mesh;
  };
  // the fuselage: the cowling at the nose, deepest at the cabin, tapering to the tail
  add(
    loft([
      [-3.75, 0.3, 0.3, 0.0],
      [-3.4, 0.5, 0.5, 0.0],
      [-2.6, 0.56, 0.6, 0.05],
      [-1.9, 0.6, 0.72, 0.15],
      [-0.3, 0.58, 0.7, 0.15],
      [1.0, 0.4, 0.5, 0.18],
      [2.6, 0.2, 0.3, 0.28],
      [3.85, 0.07, 0.16, 0.34],
    ]),
    white,
    "fuselage",
  );
  // a red stripe down each side
  for (const side of [-1, 1]) {
    const st = add(new THREE.BoxGeometry(0.02, 0.12, 5.6), red);
    st.position.set(side * 0.55, -0.1, -0.4);
    st.rotation.y = side * 0.05;
  }
  // the windows: the screen raked back, the side windows
  const windows = new THREE.Group();
  windows.name = "windows";
  const screen = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.62, 0.04), glass);
  screen.position.set(0, 0.82, -2.05);
  screen.rotation.x = 0.75; // (raked back: its top towards the tail)
  windows.add(screen);
  for (const side of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.42, 1.3), glass);
    w.position.set(side * 0.63, 0.48, -1.05); // (proud of the skin)
    windows.add(w);
  }
  plane.add(windows);
  // the wing, high on the cabin, tapering to its tips; and its struts down to the fuselage's foot
  for (const side of [-1, 1]) {
    const tip = side * 5.5;
    add(plate([[side * 0.5, -1.75], [tip, -1.55], [tip, -0.45], [side * 0.5, -0.3]], 0.14, 0.92), white, "wing");
  }
  const struts = new THREE.Group();
  struts.name = "struts";
  for (const side of [-1, 1]) {
    const a = new THREE.Vector3(side * 0.55, -0.35, -1.1), b = new THREE.Vector3(side * 2.6, 0.85, -1.1);
    const g = new THREE.CylinderGeometry(0.035, 0.035, a.distanceTo(b), 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    const m = new THREE.Mesh(g, metal);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    struts.add(m);
  }
  plane.add(struts);
  // the tail: a tailplane, and a fin swept back
  add(plate([[-1.8, 3.0], [1.8, 3.0], [1.6, 3.75], [-1.6, 3.75]], 0.08, 0.3), white, "tailplane");
  {
    const fin = new THREE.Shape([new THREE.Vector2(-2.6, 0.2), new THREE.Vector2(-3.85, 0.3), new THREE.Vector2(-3.95, 1.55), new THREE.Vector2(-3.45, 1.55)]);
    const g = new THREE.ExtrudeGeometry(fin, { depth: 0.08, bevelEnabled: false });
    g.rotateY(Math.PI / 2); // (the shape's x, -2.6 to -3.95, along z 2.6 to 3.95: at the tail)
    g.translate(-0.04, 0, 0);
    g.computeVertexNormals();
    add(g, red, "fin");
  }
  // the gear: the main wheels on their legs, the nose wheel; each in a spat
  const gear = new THREE.Group();
  gear.name = "gear";
  const wheel = (x: number, z: number) => {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 14).rotateZ(Math.PI / 2), black);
    w.position.set(x, -1.0, z);
    const spat = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8).scale(0.6, 0.9, 1.8), red);
    spat.position.set(x, -0.95, z);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, Math.hypot(x * 0.8, 0.5), 6), metal);
    leg.position.set(x * 0.6, -0.75, z);
    leg.rotation.z = x === 0 ? 0 : Math.atan2(x * 0.8, 0.5) * (x > 0 ? 1 : -1) * (x > 0 ? 1 : -1);
    gear.add(w, spat, leg);
  };
  wheel(-1.1, -0.4);
  wheel(1.1, -0.4);
  wheel(0, -3.0);
  plane.add(gear);
  // the spinner and the two blades
  add(new THREE.ConeGeometry(0.2, 0.4, 14).rotateX(-Math.PI / 2).translate(0, 0, -3.95), metal, "spinner");
  add(new THREE.BoxGeometry(2.0, 0.14, 0.05).translate(0, 0, -3.88), black, "propeller");
  // nitrous: flames from the exhaust stacks under the cowling (nitroFx.ts)
  plane.add(buildNitroFlames([[-0.42, -0.4, -2.7], [0.42, -0.4, -2.7]], 1.2));
  centreThrown(plane);
  return plane;
}

/**
 * An airliner, nose along -Z, its middle at y = 0 (the gear's height above the ground): a narrow-body
 * twin-jet (about 33 m long, 34 m span, an engine under each wing) or a wide-body tri-jet (about 55 m,
 * 50 m span, a third engine at the foot of the fin). A plain livery: white, a coloured cheatline and tail.
 */
function buildJetMesh(kind: "twinjet" | "trijet"): THREE.Group {
  const big = kind === "trijet";
  const length = big ? 55 : 33, radius = big ? 3 : 1.9, span = big ? 50 : 34;
  const plane = new THREE.Group();
  plane.name = "plane";
  plane.rotation.order = "YXZ";
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.45, metalness: 0.1 });
  const livery = new THREE.MeshStandardMaterial({ color: big ? 0x1f4e8c : 0x2a8a5a, roughness: 0.45 });
  const grey = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.4, metalness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x18222c, roughness: 0.2, metalness: 0.4 });
  const add = (mesh: THREE.Mesh, name = "") => {
    mesh.name = name;
    mesh.castShadow = true;
    plane.add(mesh);
    return mesh;
  };
  // fuselage: a tube, a rounded nose, a tapering tail cone
  const body = length * 0.78;
  const nose = -length * 0.04 - body / 2, tail = nose + body;
  add(new THREE.Mesh(loft([
    [nose-1.55*radius,0.03,0.03,0.12*radius],
    [nose-1.45*radius,0.32*radius,0.29*radius,0.11*radius],
    [nose-1.1*radius,0.62*radius,0.55*radius,0.13*radius],
    [nose-0.68*radius,0.83*radius,0.83*radius,0.24*radius],
    [nose, radius,radius,0.3*radius],
    [tail, radius,radius,0.3*radius],
    [tail+length*0.08,radius*0.76,radius*0.79,radius*0.47],
    [tail+length*0.15,radius*0.36,radius*0.4,radius*0.76],
    [tail+length*0.19,radius*0.09,radius*0.1,radius*0.88],
  ],36),white),"fuselage");
  // cheatline and cockpit windows
  add(new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.01, radius * 1.01, body * 0.98, 20, 1, true, Math.PI * 0.42, Math.PI * 0.16).rotateX(Math.PI / 2), livery)).position.set(0, radius * 0.3, -length * 0.04);
  add(new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.01, radius * 1.01, body * 0.98, 20, 1, true, Math.PI * 1.42, Math.PI * 0.16).rotateX(Math.PI / 2), livery)).position.set(0, radius * 0.3, -length * 0.04);
  // Wrap the windscreen around the sloping nose.
  const panes = new THREE.BufferGeometry();
  const screen: number[] = [], triangles: number[] = [];
  for (let i = 0; i <= 16; i++) {
    const u = (i-8)/8;
    for (const y of [0.55,0.81]) {
      const x = u * (y > 0.7 ? 0.62 : 0.81);
      const z = -1.265 + 1.05*(y-0.55) + 0.94*u*u;
      screen.push(x * radius, y * radius, nose + z * radius);
    }
    const k = 2*i;
    if (i) triangles.push(k-2,k-1,k,k,k-1,k+1);
  }
  panes.setAttribute("position",new THREE.Float32BufferAttribute(screen,3));
  panes.setIndex(triangles);
  panes.computeVertexNormals();
  add(new THREE.Mesh(panes,glass),"windscreen");
  // swept, tapered wings, low on the body (the tips a third of the root's chord, swept back about 30 degrees)
  const rootChord = big ? 10 : 6.5, tipChord = rootChord * 0.3;
  const half = span / 2, sweep = (half - radius) * 0.58;
  const rootLE = -length * 0.02 - rootChord / 2, wingY = -radius * 0.35;
  const leAt = (x: number) => rootLE + sweep * ((Math.abs(x) - radius * 0.8) / (half - radius * 0.8));
  for (const side of [-1, 1]) {
    const r0 = side * radius * 0.8, tip = side * half;
    add(new THREE.Mesh(plate([[r0, rootLE], [tip, rootLE + sweep], [tip, rootLE + sweep + tipChord], [r0, rootLE + rootChord]], 0.45, wingY), white), "wing");
    if (!big) {
      const winglet = plate([[0,0],[1.85,1.28],[1.85,1.83],[0,tipChord]],0.13,0);
      winglet.rotateZ(side === 1 ? 1.28 : Math.PI-1.28);
      add(new THREE.Mesh(winglet,livery),"winglet").position.set(tip,wingY,rootLE+sweep);
    }
  }
  // the tailplanes, swept and tapered
  for (const side of [-1, 1]) {
    const t0 = length * 0.36, tc = big ? 6 : 4.2, ts = span * 0.17;
    add(new THREE.Mesh(plate([[side * radius * 0.3, t0], [side * ts, t0 + tc * 0.8], [side * ts, t0 + tc * 1.15], [side * radius * 0.3, t0 + tc]], 0.3, radius * 0.6), white), "tailplane");
  }
  const finHeight = big ? 9 : 6.5;
  const chord = big ? 9.4 : 6.4;
  const fin = plate([[0,0],[finHeight,chord*0.74],[finHeight,chord*1.12],[0,chord]],0.5,0);
  add(new THREE.Mesh(fin.rotateZ(Math.PI/2),livery),"fin").position.set(0,radius*0.85,tail-0.045*length);
  // engines under the wings, each on a pylon, and the tri-jet's third at the foot of the fin
  const pylons = new THREE.Group();
  pylons.name = "pylons";
  plane.add(pylons);
  const engine = (x: number, y: number, z: number) => {
    const e = add(new THREE.Mesh(new THREE.CylinderGeometry(big ? 1.4 : 1, big ? 1.2 : 0.85, big ? 6 : 4, 14).rotateX(Math.PI / 2), grey), "engine");
    e.position.set(x, y, z);
    // its intake's lip, dark
    const lip = new THREE.Mesh(new THREE.TorusGeometry(big ? 1.3 : 0.92, 0.12, 6, 18), glass);
    lip.position.set(0, 0, -(big ? 3 : 2));
    const fan = big ? 1.18 : 0.79;
    const blades = Array.from({length:20},(_,i) =>
      new THREE.BoxGeometry(fan*0.077,fan*0.8,0.03).rotateY(0.55).translate(0,fan*0.55,0).rotateZ(i*Math.PI/10));
    const turbine = new THREE.Mesh(mergeGeometries(blades)!,grey);
    turbine.name = "fan";
    turbine.position.z = lip.position.z-0.065;
    e.add(turbine);
    const inlet = new THREE.Mesh(new THREE.CircleGeometry(fan,32).rotateY(Math.PI),glass);
    inlet.position.z = lip.position.z-0.014;
    e.add(inlet);
    e.add(lip); // (its intake's lip goes with it, thrown clear in a crash)
  };
  const out = span * (big ? 0.18 : 0.17);
  const engY = wingY - (big ? 1.8 : 1.3);
  for (const side of [-1, 1]) {
    const ez = leAt(out) + (big ? 1 : 0.6);
    engine(side * out, engY, ez);
    const py = new THREE.Mesh(new THREE.BoxGeometry(0.35, wingY - engY, big ? 5 : 3.5), white);
    py.position.set(side * out, (wingY + engY) / 2 + 0.3, ez + 0.6);
    pylons.add(py);
  }
  if (big) engine(0, radius * 0.6 + 1, length * 0.4);
  // nitrous: flames from the engines' tails (nitroFx.ts)
  const eLen = big ? 6 : 4;
  const tails: [number, number, number][] = [[out, engY, leAt(out) + (big ? 1 : 0.6) + eLen / 2], [-out, engY, leAt(out) + (big ? 1 : 0.6) + eLen / 2]];
  if (big) tails.push([0, radius * 0.6 + 1, length * 0.4 + eLen / 2]);
  plane.add(buildNitroFlames(tails, big ? 9 : 6.5));
  // the cabin's windows, a dark line down each side, and the doors
  const windows = new THREE.Group();
  windows.name = "windows";
  for (const side of [-1, 1]) {
    const count = Math.floor(body * 0.79 / 0.78);
    const ports = Array.from({length:count},(_,i) =>
      new THREE.SphereGeometry(1,10,6).scale(0.055,0.205,0.145)
        .rotateZ(side*0.32).translate(side*radius*0.953,radius*0.62,-length*0.04+(i-(count-1)/2)*0.78));
    windows.add(new THREE.Mesh(mergeGeometries(ports)!,glass));
    for (const dz of [-body * 0.43, body * 0.4]) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.05, radius * 0.9, 1.0), grey);
      d.position.set(side * radius * 0.97, radius * 0.3 + radius * 0.1, -length * 0.04 + dz);
      windows.add(d);
    }
  }
  plane.add(windows);
  // the gear: two main legs with their bogies under the wings' roots, the nose leg forward; down to the ground
  const gear = new THREE.Group();
  gear.name = "gear";
  const foot = -AIRCRAFT[kind].gear;
  const belly = radius * 0.3 - radius * 0.85;
  const tyre = big ? 0.65 : 0.55;
  const leg = (x: number, z: number, wheels: number) => {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, belly - (foot + tyre), 8), grey);
    l.position.set(x, (belly + foot + tyre) / 2, z);
    gear.add(l);
    for (let k = 0; k < wheels; k++) {
      for (const s of [-1, 1]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(tyre, tyre, 0.45, 14).rotateZ(Math.PI / 2), glass);
        w.position.set(x + s * 0.35, foot + tyre, z + (k - (wheels - 1) / 2) * (tyre * 2.2));
        gear.add(w);
      }
    }
  };
  leg(-radius * 1.2, rootLE + rootChord * 0.65, big ? 2 : 1);
  leg(radius * 1.2, rootLE + rootChord * 0.65, big ? 2 : 1);
  leg(0, -length * 0.38, 1);
  plane.add(gear);
  centreThrown(plane);
  return plane;
}

/**
 * A fast jet, grey, of no particular air force, nose along -Z, its wheels `gear` below its middle:
 * - the fighter: a slim body, one engine, swept wings mid-body, one fin and a bubble canopy;
 * - the jump jet: stubbier, a shoulder wing drooping to its tips, intakes either side of the cockpit and
 *   four swivelling nozzles on its flanks (the ones that hold it up in the hover).
 */
function buildFastJetMesh(kind: "fighter" | "jumpjet"): THREE.Group {
  const jump = kind === "jumpjet";
  const { length, span, gear: GEAR } = AIRCRAFT[kind];
  const plane = new THREE.Group();
  plane.name = "plane";
  plane.rotation.order = "YXZ";
  const paint = new THREE.MeshStandardMaterial({ color: jump ? 0x6e7a6a : 0x8c949c, roughness: 0.55, metalness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a3f44, roughness: 0.5, metalness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x2a3a40, roughness: 0.1, metalness: 0.6, transparent: true, opacity: 0.85 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.9 });
  const add = (mesh: THREE.Mesh, name = "") => {
    mesh.name = name;
    mesh.castShadow = true;
    plane.add(mesh);
    return mesh;
  };
  const half = length / 2;
  const r = jump ? 0.95 : 0.75; // the body's half-width
  // the body: a pointed nose, the cockpit, the full body, tapering to the jet pipe
  add(new THREE.Mesh(loft([
    [-half, 0.02, 0.02, 0.1],
    [-half + length * 0.12, r * 0.45, r * 0.5, 0.1],
    [-half + length * 0.3, r * 0.85, r * 0.85, 0.15],
    [-half + length * 0.5, r, r * 0.95, 0.1],
    [half - length * 0.12, r * 0.9, r * 0.85, 0.1],
    [half, r * 0.6, r * 0.6, 0.15],
  ],28), paint), "fuselage");
  // the canopy, a stretched bubble over the cockpit
  const canopy = add(new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10).scale(r * 0.55, r * 0.55, length * 0.11), glass), "canopy");
  canopy.position.set(0, r * 0.7, -half + length * 0.27);
  const frame = new THREE.TorusGeometry(r*0.55,0.034,6,24);
  add(new THREE.Mesh(frame,dark),"canopy frame").position.copy(canopy.position);
  // intakes: a pair either side of the cockpit
  for (const side of [-1, 1]) {
    const width = jump ? 0.49 : 0.34;
    const duct = loft([[0,width,0.48,0],[0.16,width+0.045,0.51,0],
      [1.35,width,0.48,0.04],[length*0.24,0.1,0.18,0.08]],20);
    const intake = add(new THREE.Mesh(duct,paint),"intake");
    intake.position.set(side*r*0.94,jump ? 0.12 : -0.21,-length*0.16);
    const throat = new THREE.CircleGeometry(1,20).scale(width*0.93,0.44,1).rotateY(Math.PI);
    const mouth = add(new THREE.Mesh(throat,tyreMat),"intake throat");
    mouth.position.copy(intake.position);
    mouth.position.z -= 0.015;
  }
  // swept wings: the fighter's mid-body, the jump jet's high and drooping to its tips
  const rootLE = jump ? -length * 0.05 : -length * 0.08, rootChord = length * (jump ? 0.36 : 0.42), tipChord = rootChord * 0.25;
  const sweep = (span / 2) * (jump ? 0.55 : 0.75);
  const wingY = jump ? r * 0.75 : 0;
  for (const side of [-1, 1]) {
    const w = add(new THREE.Mesh(plate([[side * r * 0.7, rootLE], [side * span / 2, rootLE + sweep], [side * span / 2, rootLE + sweep + tipChord], [side * r * 0.7, rootLE + rootChord]], 0.18, 0), paint), "wing");
    w.position.y = wingY;
    w.rotation.z = jump ? -side * 0.12 : 0; // (anhedral: the jump jet's tips droop)
  }
  // the tail: a swept fin, and swept tailplanes
  const finH = jump ? 2.4 : 3.2, finC = length * 0.2;
  const fin = add(new THREE.Mesh(plate([[0, 0], [finH, finC * 0.7], [finH, finC * 1.05], [0, finC]], 0.15, 0).rotateZ(Math.PI / 2), paint), "fin");
  fin.position.set(0, r * 0.8, half - finC - length * 0.03);
  for (const side of [-1, 1]) {
    const ts = span * 0.32, t0 = half - length * 0.2;
    add(new THREE.Mesh(plate([[side * r * 0.6, t0], [side * ts, t0 + length * 0.12], [side * ts, t0 + length * 0.17], [side * r * 0.6, t0 + length * 0.17]], 0.12, jump ? r * 0.35 : 0), paint), "tailplane");
  }
  // the engine: the fighter's one jet pipe at the tail; the jump jet's four nozzles on its flanks
  const tails: [number, number, number][] = [];
  if (jump) {
    for (const side of [-1, 1]) {
      for (const z of [-length * 0.08, length * 0.12]) {
        const n = add(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.9, 10).rotateX(Math.PI / 2), dark), "engine");
        n.position.set(side * (r + 0.25), -0.25, z);
        n.name = "nozzle";
        const outlet = new THREE.Mesh(new THREE.CircleGeometry(0.275,18),tyreMat);
        outlet.position.z = 0.455;
        n.add(outlet);
        const vanes = [-0.12,0,0.12].map(y => new THREE.BoxGeometry(0.46,0.022,0.055).translate(0,y,0.47));
        n.add(new THREE.Mesh(mergeGeometries(vanes)!,paint));
        tails.push([side * (r + 0.25), -0.25, z + 0.5]);
      }
    }
  } else {
    const pipe = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.5, 1.2, 14).rotateX(Math.PI / 2), dark), "engine");
    pipe.position.set(0, 0.15, half + 0.3);
    tails.push([0, 0.15, half + 0.9]);
  }
  plane.add(buildNitroFlames(tails, jump ? 2.5 : 5));
  // the gear: a nose leg and two mains (the jump jet's mains under its body, outriggers at its wingtips)
  const g = new THREE.Group();
  g.name = "gear";
  const foot = -GEAR, tyre = 0.35;
  const leg = (x: number, z: number, top: number) => {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, top - (foot + tyre), 6), dark);
    l.position.set(x, (top + foot + tyre) / 2, z);
    g.add(l);
    const w = new THREE.Mesh(new THREE.CylinderGeometry(tyre, tyre, 0.25, 12).rotateZ(Math.PI / 2), tyreMat);
    w.position.set(x, foot + tyre, z);
    g.add(w);
  };
  leg(0, -half + length * 0.2, -r * 0.6);
  if (jump) {
    leg(0, length * 0.08, -r * 0.6);
    for (const side of [-1, 1]) leg(side * span * 0.42, rootLE + sweep * 0.85 + tipChord, wingY - span * 0.42 * 0.12);
  } else {
    for (const side of [-1, 1]) leg(side * r * 1.4, rootLE + rootChord * 0.6, -r * 0.2);
  }
  plane.add(g);
  centreThrown(plane);
  return plane;
}
