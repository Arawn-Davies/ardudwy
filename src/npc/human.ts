import { choices, defaultLook, tones, hairDyes, fabric, type Appearance } from "./appearance";
import { createLocomotion } from "./locomotion";
import { dressFigures } from "./avatar";
import { type BodyPose, POSE as HELD } from "../player/poses";
import { closeDetail } from "../render/closeDetail";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { eryri } from "../render/eryri";
import { type Outfit, accessories, face, facialFeatures, hair } from "./wardrobe";
import { type Pedestrian, type WalkGraph, pedestrianPoseInto, type PedestrianPose } from "./pedestrians";

/**
 * Plain human figures: head and hair, torso, arms and legs, about 1.77 m tall,
 * standing at the origin and facing -Z. Generic stand-ins, not anyone in
 * particular.
 */

type Part = {
  name: string;
  /** Joint the part turns about when walking. */
  pivot: [number, number, number];
  make: () => THREE.BufferGeometry;
  /** +1 swings forward when the left leg does, -1 opposite, 0 not at all. */
  swing: number;
  /** How far it swings, radians. */
  reach: number;
  look: "skin" | "hair" | "coat" | "trousers";
};

const box = (w: number, h: number, d: number, dy: number) => () => new THREE.BoxGeometry(w, h, d).translate(0, dy, 0);

const PARTS: Part[] = [
  { name: "leftLeg", pivot: [-0.1, 0.9, 0], make: box(0.15, 0.9, 0.17, -0.45), swing: 1, reach: 0.5, look: "trousers" },
  { name: "rightLeg", pivot: [0.1, 0.9, 0], make: box(0.15, 0.9, 0.17, -0.45), swing: -1, reach: 0.5, look: "trousers" },
  { name: "torso", pivot: [0, 0.9, 0], make: box(0.42, 0.62, 0.24, 0.31), swing: 0, reach: 0, look: "coat" },
  { name: "leftArm", pivot: [-0.27, 1.47, 0], make: box(0.11, 0.64, 0.12, -0.32), swing: -1, reach: 0.4, look: "coat" },
  { name: "rightArm", pivot: [0.27, 1.47, 0], make: box(0.11, 0.64, 0.12, -0.32), swing: 1, reach: 0.4, look: "coat" },
  {
    name: "head",
    pivot: [0, 1.52, 0],
    make: () => new THREE.SphereGeometry(0.12, 14, 10).translate(0, 0.13, 0),
    swing: 0,
    reach: 0,
    look: "skin",
  },
  {
    name: "hair",
    pivot: [0, 1.52, 0],
    make: () => new THREE.SphereGeometry(0.126, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.15, 0.005),
    swing: 0,
    reach: 0,
    look: "hair",
  },
];

const LOOKS = {
  skin: [0xf1c9a5, 0xe0ac86, 0xc68e64, 0x9a6844, 0x6b4630, 0xf5d5bc],
  hair: [0x2a1e16, 0x4a3222, 0x7a5a36, 0xb08a52, 0x8a8a88, 0x1a1a1a, 0x9c4a24],
  coat: [0x2f4a6b, 0x6b2f3a, 0x3d5a3a, 0x6a5a3c, 0x4a4a52, 0x7a6a8a, 0x8a5a2a, 0x2a5a5a, 0xb0a890, 0x3a3a3a],
  trousers: [0x23262e, 0x2e3a52, 0x3e3a34, 0x55504a, 0x1c1c1c, 0x4a4238],
};
const POLICE = { coat: 0x16213d, trousers: 0x16213d };
const DEALER = { coat: 0x101010, trousers: 0x4a4a4a }; // dark hoodie, grey joggers

/** A repeatable pick from a list for person `seed` and part of the outfit `salt`. */
function pick<T>(list: T[], seed: number, salt: number): T {
  const h = Math.imul((seed + 1) * 2654435761 ^ (salt * 40503), 0x45d9f3b) >>> 0;
  return list[(h >>> 8) % list.length];
}

// Dewi: shaggy brown from head to foot (his hair, his beard, his coat of it)
const HAIRY: Record<Part["look"], number> = { skin: 0xc79a7a, hair: 0x3b2a1e, coat: 0x5a3e2b, trousers: 0x4a3324 };

function colourFor(look: Part["look"], seed: number, police: boolean, dealer = false, hairy = false): number {
  if (hairy) return HAIRY[look];
  if (police && (look === "coat" || look === "trousers")) return POLICE[look];
  if (dealer && (look === "coat" || look === "trousers")) return DEALER[look];
  const salt = { skin: 1, hair: 2, coat: 3, trousers: 4 }[look];
  return pick(LOOKS[look], seed, salt);
}

/** People are drawn at this fraction of life size: life size, 1.77 m, with the life-size cars and buildings (at 0.6
 * they were 1.06 m, a child's height, up to a car's waist). */
export const FIGURE_SCALE = 1;
const STRIDE = 1.5 * FIGURE_SCALE; // metres per full cycle of the legs

/** A leg's length, hip to sole, and an arm's, shoulder to hand (the figure's own units). */
const LEG = 0.9;

// ERYRI's people (from f60f31f): limbs and a jacket turned as tapering sections, not boxes; a shaped face and hair
// (wardrobe.ts). Both ports use these for the player. Crowds can use the cheaper shapes.
function profile(points: [number, number][], depth: number) {
  return new THREE.LatheGeometry(points.map(([y, radius]) => new THREE.Vector2(radius, y)), 12).scale(1, 1, depth);
}
const trouser = () => profile([[-0.9, 0], [-0.89, 0.068], [-0.63, 0.081], [-0.45, 0.075], [-0.15, 0.095], [0, 0.096], [0.04, 0]], 1.09);
const sleeve = () => profile([[-0.65, 0], [-0.633, 0.046], [-0.6, 0.047], [-0.587, 0.056], [-0.36, 0.06], [-0.28, 0.058], [-0.08, 0.072], [0, 0.066], [0.045, 0.038], [0.054, 0]], 1.04);
// The collar and shoulder slope follow the neck. Keep the same ring count
// for instanced crowds, with more room across the chest than the lower back.
function jacket() {
  const g = profile([[-0.035, 0], [-0.02, 0.204], [0.08, 0.201], [0.21, 0.174],
    [0.42, 0.199], [0.535, 0.218], [0.58, 0.196], [0.625, 0.105], [0.657, 0.092], [0.661, 0]], 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), z = p.getZ(i);
    const shoulder = THREE.MathUtils.smoothstep(y, 0.41, 0.54);
    const neck = THREE.MathUtils.smoothstep(y, 0.54, 0.65);
    const depth = 0.66 - 0.125 * shoulder + 0.28 * neck;
    const chest = Math.exp(-(((y - 0.43) / 0.12) ** 2));
    p.setZ(i, z * (depth + (z < 0 ? 0.084 * chest : 0)) + 0.012 * neck);
  }
  g.computeVertexNormals();
  return g;
}
const DETAILED: Record<string, () => THREE.BufferGeometry> = { leftLeg: trouser, rightLeg: trouser, torso: jacket, leftArm: sleeve, rightArm: sleeve, head: face, hair };
/** A part's shape: ERYRI's when `detailed`, else the plain one. */
const shapeOf = (part: Part, detailed: boolean) => (detailed && DETAILED[part.name]) || part.make;
const ARM = 0.64;

/** Swimming, how far forward a figure lies (radians from upright): face down, nearly flat in the water. */
const SWIM_LEAN = 1.3;
/** Swimming, how far its feet are lifted from where they'd stand: its back at the water's surface (walker.ts SWIM_SINK under it). */
/** Seated (`seat()`), how far the hips (the cushion) are over the figure's origin: put it that far under a seat. */
export const SEATED_DROP = 0.9 * FIGURE_SCALE;
export const SWIM_LIFT = 0.93; // (its feet 0.32 m under: lying in the water, the head and shoulders out)

/** One figure as a scene object, for the player; `animate` poses it at a point in its stride. */
const POSE: PedestrianPose = { x: 0, z: 0, heading: 0, fallen: 0 };
export function buildHumanFigure(seed: number, detailed = eryri(), player = false): {
  group: THREE.Group;
  animate: (phase: number, pitch?: number, aiming?: boolean) => void;
  /** Pose as if sitting in a car seat: legs forward, hands out to the wheel. */
  sit: () => void;
  /** Sat as a passenger: thighs forward, knees bent square, the shins down to the floor, the hands on the lap. */
  seat: () => void;
  /**
   * Swimming at `phase` in its stroke: lying forward, face down, the arms going round in a crawl (one over as the
   * other pulls) and the legs kicking. Where it is in the water is the caller's (SWIM_LIFT up from its feet).
   */
  glide: (seconds: number) => void;
  swim: (phase: number) => void;
  /**
   * Held as `pose` says (player/poses.ts), `much` of the way there (0 to 1) from how it was just posed: falling,
   * tumbling, getting up. Tips the figure about its hips, so put it where its feet would be first, each frame.
   */
  body: (pose: BodyPose, much: number) => void;
  /**
   * Riding a bicycle (items/bikeMesh.ts, the figure where BIKE_SEAT puts it), `targets` its pedals and bars in the
   * figure's own units (bikeMesh.ts riderTargets): each foot on its pedal (thigh and shin to it, the knee
   * bending), leaning forward to the bars, the head up.
   */
  ride: (targets: { left: THREE.Vector3; right: THREE.Vector3; bars: THREE.Vector3 }) => void;
  /** Both arms up in the air, or back down. */
  cheer: (up: boolean) => void;
  /** Hang its arms from the shoulders, elbows and wrists of a body that's one piece (body.ts). */
  fit: (at: { shoulder: number[]; elbow: number[]; wrist: number[]; knee: number[] }) => void;
  /** Hold `item` in the right hand (undefined for empty), and raise the arm to aim if `aim`. */
  hold: (item: THREE.Object3D | undefined, aim: boolean) => void;
} {
  const group = new THREE.Group();
  group.scale.setScalar(FIGURE_SCALE);
  const joints: { joint: THREE.Object3D; part: Part; pivot: THREE.Vector3 }[] = [];
  let armLength = ARM;
  const knees = new Map<string, THREE.Object3D>(); // each leg's knee: its shin hangs from it
  const elbows: THREE.Group[] = [];
  const ankles: THREE.Group[] = [];
  let held = false;
  for (const part of PARTS) {
    const joint = new THREE.Group();
    joint.position.set(...part.pivot);
    const material = new THREE.MeshStandardMaterial({ color: colourFor(part.look, seed, false), roughness: 0.85 });
    if (part.look === "coat" || part.look === "trousers") closeDetail(material, "twill");
    if (part.name.endsWith("Leg")) {
      // a leg in two, thigh and shin, hinged at the knee (straight, it's the one box it was)
      const thigh = new THREE.Mesh(detailed ? profile([[-0.47, 0], [-0.45, 0.075], [-0.4, 0.08], [-0.15, 0.095], [0, 0.096], [0.045, 0]], 1.1) : new THREE.BoxGeometry(0.15, LEG / 2, 0.17).translate(0, -LEG / 4, 0), material);
      thigh.name = part.name;
      const knee = new THREE.Group();
      knee.position.y = -LEG / 2;
      const shin = new THREE.Mesh(detailed ? profile([[-0.4, 0], [-0.39, 0.072], [-0.29, 0.068], [-0.14, 0.082], [0, 0.075], [0.03, 0]], 1.06) : new THREE.BoxGeometry(0.15, LEG / 2, 0.17).translate(0, -LEG / 4, 0), material);
      shin.name = part.name.replace("Leg", "Shin");
      knee.add(shin);
      if (detailed) {
        // ERYRI: a shoe on the end of it
        const shoe = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), new THREE.MeshStandardMaterial({ color: 0x282421, roughness: 0.57 }));
        shoe.scale.set(0.079, 0.064, 0.14);
        shoe.position.set(0, -0.386, -0.046);
        shoe.name = part.name.replace("Leg", "Shoe");
        if (player) {
          const ankle = new THREE.Group();
          ankle.name = part.name.replace("Leg","Ankle");
          ankle.position.y = -0.35;
          shoe.position.y += 0.35;
          ankle.add(shoe);
          knee.add(ankle);
          ankles.push(ankle);
        } else knee.add(shoe);
      }
      joint.add(thigh, knee);
      knees.set(part.name, knee);
    } else {
      const mesh = new THREE.Mesh(shapeOf(part, detailed)(), material);
      mesh.name = part.name;
      joint.add(mesh);
      if (detailed && part.name.endsWith("Arm")) {
        // ERYRI: a hand at the end of the sleeve
        const hand = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshStandardMaterial({ color: colourFor("skin", seed, false) }));
        hand.scale.set(0.044, 0.074, 0.052);
        hand.position.y = -0.654;
        hand.name = part.name.replace("Arm", "Hand");
        if (player) {
          const elbow = new THREE.Group();
          elbow.name = part.name.replace("Arm","Elbow");
          elbow.position.set(0,-0.327,0.021);
          hand.position.sub(elbow.position);
          elbow.add(hand);
          joint.add(elbow);
          elbows.push(elbow);
        } else joint.add(hand);
      }
    }
    group.add(joint);
    joints.push({ joint, part, pivot: new THREE.Vector3(...part.pivot) });
  }
  if (player) {
    // (what bends the one-piece body: body.ts boneMatrices)
    const named = (name: string) => joints.find((j) => j.part.name === name)!.joint;
    group.userData.joints = [named("torso"), named("head"), named("rightArm"), elbows[1], named("rightLeg"), knees.get("rightLeg")!, ankles[1],
      named("leftArm"), elbows[0], named("leftLeg"), knees.get("leftLeg")!, ankles[0]];
    const resting = () => (group.userData.joints as THREE.Object3D[]).map((joint) => {
      const at = joint.position.clone();
      for (let o = joint.parent; o && o !== group; o = o.parent) at.add(o.position);
      return at;
    });
    group.userData.rest = resting();
    group.userData.fit = (at: { shoulder: number[]; elbow: number[]; wrist: number[]; knee: number[] }) => {
      // (whatever it's doing now, it goes on doing)
      const off = joints.map(({ joint, pivot }) => joint.position.clone().sub(pivot));
      for (const one of joints) one.joint.position.copy(one.pivot);
      for (const one of joints) if (one.part.name.endsWith("Arm")) {
        const side = one.part.name.startsWith("left") ? -1 : 1, [x, y, z] = at.shoulder;
        one.pivot.set(side * x, y, z);
        one.joint.position.copy(one.pivot);
        const elbow = elbows[side < 0 ? 0 : 1];
        elbow.position.set(side * (at.elbow[0] - x), at.elbow[1] - y, at.elbow[2] - z);
        // (in the palm: on past the wrist, the way the forearm goes)
        const grip = new THREE.Vector3(side * at.wrist[0], at.wrist[1], at.wrist[2]), from = new THREE.Vector3(side * at.elbow[0], at.elbow[1], at.elbow[2]);
        elbow.userData.grip = grip.clone().sub(from).add(grip.sub(from).normalize().multiplyScalar(0.085));
        for (const c of elbow.children) if (c.name.startsWith("weapon:")) c.position.copy(elbow.userData.grip);
      }
      // (its shins hang where they are under its hips)
      for (const [name, knee] of knees) knee.position.set((name.startsWith("left") ? -1 : 1) * (at.knee[0] - 0.1), at.knee[1] - 0.9, at.knee[2]);
      armLength = at.shoulder[1] - at.wrist[1] + 0.085;
      fitted = true;
      group.userData.rest = resting();
      joints.forEach(({ joint }, k) => joint.position.add(off[k]));
    };
    // Two extra draws for the close-up figure only. The trim follows the
    // existing joints, including in the driver's seat and on a bicycle.
    const trim = new THREE.MeshStandardMaterial({ color: 0x282128, roughness: 0.78 });
    const head = joints.find((j) => j.part.name === "head")!.joint;
    const faceTrim = new THREE.Mesh(facialFeatures(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
    faceTrim.name = "facialFeatures";
    head.add(faceTrim);
    const chest = joints.find((j) => j.part.name === "torso")!.joint;
    const collar = profile([[0.568, 0.156], [0.605, 0.162], [0.679, 0.123], [0.682, 0.091], [0.616, 0.085]], 0.88);
    const hem = profile([[-0.019, 0.212], [0.002, 0.215], [0.028, 0.213]], 0.65);
    const zip = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, -0.138), new THREE.Vector3(0, 0.21, -0.118),
      new THREE.Vector3(0, 0.52, -0.155), new THREE.Vector3(0, 0.653, -0.127),
    ]), 14, 0.006, 5);
    const pockets = [-1, 1].map((side) => new THREE.TubeGeometry(new THREE.LineCurve3(
      new THREE.Vector3(side * 0.137, 0.09, -0.098), new THREE.Vector3(side * 0.082, 0.227, -0.108),
    ), 1, 0.006, 5));
    const jacketTrim = new THREE.Mesh(mergeGeometries([collar, hem, zip, ...pockets]), trim);
    jacketTrim.name = "jacketTrim";
    chest.add(jacketTrim);
  }
  /** How far across from its joint a sleeve's shoulder end is, as it's dressed now (avatar.ts). */
  const insets = new WeakMap<THREE.BufferGeometry, number>();
  let fitted = false;
  const shoulderInset = (joint: THREE.Object3D) => {
    if (fitted) return 0; // (its joint is where its shoulder is)
    const g = (joint.children.find((c) => c.name.endsWith("Arm")) as THREE.Mesh).geometry;
    let inset = insets.get(g);
    if (inset === undefined) {
      const p = g.attributes.position;
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < p.count; i++) if (p.getY(i) > -0.07) {
        lo = Math.min(lo, p.getX(i));
        hi = Math.max(hi, p.getX(i));
      }
      insets.set(g, (inset = lo <= hi ? (lo + hi) / 2 : 0));
    }
    return inset;
  };
  group.rotation.order = "YXZ"; // (turned to face its way first, then lying forward to swim)
  /** Back to standing: every joint at its pivot, knees straight, upright (after riding, which moves them). */
  let gliding = false;
  const hips = new THREE.Vector3();
  const showWeapon = (visible: boolean) => {
    for (const arm of elbows) for (const c of arm.children)
      if (c.name.startsWith("weapon:")) c.visible = visible;
  };
  const stand = () => {
    if (gliding) { showWeapon(true); gliding = false; }
    group.rotation.x = 0;
    group.rotation.z = 0;
    for (const { joint, pivot } of joints) {
      joint.position.copy(pivot);
      joint.rotation.set(0, 0, 0);
    }
    for (const k of knees.values()) k.rotation.x = 0;
    for (const elbow of elbows) elbow.rotation.set(0,0,0);
    for (const ankle of ankles) ankle.rotation.set(0,0,0);
  };
  /** The angle (about x) a limb hanging straight down turns to point from `from` to `to` (y, z), as rotation.x. */
  const aim = (fy: number, fz: number, ty: number, tz: number) => Math.atan2(-(tz - fz), -(ty - fy));
  return {
    group,
    fit: (at) => (group.userData.fit as (a: typeof at) => void)?.(at),
    animate(phase: number, pitch = 0, aiming = true) {
      stand();
      for (const { joint, part } of joints) joint.rotation.x = part.swing * Math.sin(phase) * part.reach;
      // the knee bends as the leg swings back (the heel coming up), straight as it reaches forward
      for (const { joint, part } of joints) {
        const knee = knees.get(part.name);
        if (knee) knee.rotation.x = Math.min(0, joint.rotation.x) * 1.4;
      }
      if (held && aiming) joints.find((j) => j.part.name === "rightArm")!.joint.rotation.x = Math.PI / 2 + pitch; // follow the crosshair
    },
    hold(item: THREE.Object3D | undefined, aim: boolean) {
      const arm = elbows[1] ?? joints.find((j) => j.part.name === "rightArm")!.joint;
      for (const c of [...arm.children]) if (c.name.startsWith("weapon:")) arm.remove(c);
      if (item) {
        if (arm.userData.grip) item.position.copy(arm.userData.grip);
        else {
          item.position.set(arm.userData.gripX ?? 0, -0.62, 0.02);
          if (elbows.length) item.position.sub(arm.position); // in the hand, at the end of the arm
        }
        // models are full size, like the figure's own parts, and scale with it
        item.rotation.set(aim ? -Math.PI / 2 : 2.1, 0, 0); // a gun's barrel along the raised arm; a club held up and forward
        arm.add(item);
      }
      held = aim;
    },
    cheer(up: boolean) {
      for (const { joint, part } of joints) {
        if (part.name.endsWith("Arm")) {
          joint.rotation.x = up ? Math.PI * 0.95 : 0;
          joint.rotation.z = up ? (part.name.startsWith("left") ? 0.25 : -0.25) : 0;
        }
      }
    },
    body(pose: BodyPose, much: number) {
      const mix = (from: number, to: number) => from + (to - from) * much;
      const bend = pose[HELD.bend] * much;
      const hang = (joint: THREE.Object3D, pivot: THREE.Vector3) => {
        // (the back bends at the hips: the head and arms go with it)
        const y = pivot.y - 0.9, z = pivot.z;
        joint.position.set(pivot.x, 0.9 + y * Math.cos(bend) - z * Math.sin(bend), y * Math.sin(bend) + z * Math.cos(bend));
      };
      for (const { joint, part, pivot } of joints) {
        const left = part.name.startsWith("left"), side = left ? -1 : 1;
        if (part.name.endsWith("Arm")) {
          const at = HELD.arms[left ? 0 : 1], out = side * pose[at + 1];
          joint.rotation.set(mix(joint.rotation.x, pose[at] + bend), mix(joint.rotation.y, 0), mix(joint.rotation.z, out));
          hang(joint, pivot);
          // (raised about its own shoulder, as under a parachute: glide)
          const inset = shoulderInset(joint), turn = joint.rotation.z, high = Math.sin(turn / 2) ** 2;
          joint.position.x += inset * (1 - Math.cos(turn)) - side * 0.014 * high;
          joint.position.y += 0.006 * high - inset * Math.sin(turn);
          const elbow = elbows[left ? 0 : 1];
          if (elbow) elbow.rotation.set(mix(elbow.rotation.x, pose[at + 2]), mix(elbow.rotation.y, 0), mix(elbow.rotation.z, side * pose[at + 3]));
        } else if (part.name.endsWith("Leg")) {
          const at = HELD.legs[left ? 0 : 1];
          joint.rotation.set(mix(joint.rotation.x, pose[at]), mix(joint.rotation.y, 0), mix(joint.rotation.z, side * pose[at + 1]));
          joint.position.set(mix(joint.position.x, pivot.x), mix(joint.position.y, pivot.y), mix(joint.position.z, pivot.z));
          const knee = knees.get(part.name), ankle = ankles[left ? 0 : 1];
          if (knee) knee.rotation.x = mix(knee.rotation.x, pose[at + 2]);
          if (ankle) ankle.rotation.set(mix(ankle.rotation.x, pose[at + 3]), mix(ankle.rotation.y, 0), mix(ankle.rotation.z, 0));
        } else if (part.name === "torso") {
          joint.rotation.set(mix(joint.rotation.x, pose[HELD.bend]), mix(joint.rotation.y, 0), mix(joint.rotation.z, 0));
          joint.position.copy(pivot);
        } else {
          joint.rotation.set(mix(joint.rotation.x, pose[HELD.bend] + pose[HELD.nod]), mix(joint.rotation.y, 0), mix(joint.rotation.z, 0));
          hang(joint, pivot);
        }
      }
      // tipped and rolled about the hips, and those at their height off the ground
      group.rotation.x = pose[HELD.lean] * much;
      group.rotation.z = pose[HELD.roll] * much;
      hips.set(0, 0.9 * FIGURE_SCALE, 0).applyEuler(group.rotation);
      group.position.x -= hips.x;
      group.position.y += mix(0.9, pose[HELD.hips]) * FIGURE_SCALE - hips.y;
      group.position.z -= hips.z;
    },
    glide(seconds: number) {
      stand();
      gliding = true;
      showWeapon(false);
      const swing = Math.sin(seconds * 1.65);
      for (const {joint, part, pivot} of joints) {
        const side = part.name.startsWith("left") ? -1 : 1;
        if (part.name.endsWith("Arm")) {
          // (raised about its own shoulder: a dressed sleeve's is in from the joint, and turned about that, it swung
          // out clear of the body)
          const turn = side * 2.3, inset = shoulderInset(joint);
          joint.rotation.z = turn;
          joint.position.set(pivot.x + inset * (1 - Math.cos(turn)) - side * 0.014, pivot.y - inset * Math.sin(turn) + 0.006, pivot.z); // (a raised arm takes its shoulder in and up)
          const elbow = elbows[side < 0 ? 0 : 1];
          if (elbow) elbow.rotation.z = side * 0.95;
        } else if (part.name.endsWith("Leg")) {
          joint.rotation.set(0.42 + 0.12*swing + side*0.06, 0, side*0.09);
          const knee = knees.get(part.name);
          if (knee) knee.rotation.x = -0.64 - 0.10*Math.sin(seconds*1.65 - 0.6);
        } else if (part.name === "torso") joint.rotation.x = 0.06 + swing*0.025;
      }
    },
    swim(phase: number) {
      stand();
      group.rotation.x = -SWIM_LEAN;
      for (const { joint, part } of joints) {
        if (part.name === "leftArm") joint.rotation.x = Math.PI + phase; // (straight up past the head, then pulling)
        else if (part.name === "rightArm") joint.rotation.x = phase;
        else if (part.name.endsWith("Leg")) joint.rotation.x = part.swing * 0.35 * Math.sin(phase * 3);
        else joint.rotation.x = 0;
      }
    },
    ride({ left, right, bars }) {
      stand();
      // each foot on its pedal: the thigh and shin to it (two equal bones), the knee forward
      for (const [name, pedal] of [["leftLeg", left], ["rightLeg", right]] as const) {
        const { joint, part } = joints.find((j) => j.part.name === name)!;
        const [, hy, hz] = part.pivot;
        const knee = knees.get(name)!, behind = knee.position.z;
        // (its knee isn't quite under its hip: the pedal's that much further off, whichever way the thigh points)
        for (let k = 0; k < 5; k++) {
          const y = pedal.y + behind * Math.sin(joint.rotation.x), z = pedal.z - behind * Math.cos(joint.rotation.x);
          const bend = Math.acos(Math.min(Math.hypot(y - hy, z - hz), LEG * 0.999) / LEG); // (each bone half the leg: the triangle's base angle)
          joint.rotation.x = aim(hy, hz, y, z) + bend;
          knee.rotation.x = -2 * bend;
        }
      }
      // leaning forward from the hips until the hands reach the bars (the arms straight to them)
      const hip = PARTS.find((p) => p.name === "torso")!.pivot;
      const arm = joints.find((j) => j.part.name === "rightArm")!.pivot;
      const up = arm.y - hip[1], back = arm.z - hip[2];
      const shoulder = (lean: number) => ({ y: hip[1] + up * Math.cos(lean) + back * Math.sin(lean), z: hip[2] - up * Math.sin(lean) + back * Math.cos(lean) });
      let lo = 0, hi = 1.4;
      for (let k = 0; k < 30; k++) {
        const mid = (lo + hi) / 2, s = shoulder(mid);
        if (Math.hypot(bars.y - s.y, bars.z - s.z) > armLength) lo = mid;
        else hi = mid;
      }
      const lean = (lo + hi) / 2, s = shoulder(lean);
      for (const { joint, part, pivot } of joints) {
        if (part.name.endsWith("Leg")) continue;
        const ry = pivot.y - hip[1], rz = pivot.z - hip[2];
        joint.position.set(pivot.x, hip[1] + ry * Math.cos(lean) + rz * Math.sin(lean), hip[2] - ry * Math.sin(lean) + rz * Math.cos(lean));
        if (part.name === "torso") joint.rotation.x = -lean;
        else if (part.name.endsWith("Arm")) joint.rotation.x = aim(s.y, s.z, bars.y, bars.z);
        else joint.rotation.x = -lean * 0.4; // (the head up, looking ahead)
      }
    },
    sit() {
      stand();
      for (const { joint, part } of joints) {
        if (part.name.endsWith("Leg")) joint.rotation.x = Math.PI / 2;
        else if (part.name.endsWith("Arm")) joint.rotation.x = 1.1;
        else joint.rotation.x = 0;
      }
    },
    seat() {
      stand();
      for (const { joint, part } of joints) {
        if (part.name.endsWith("Leg")) {
          joint.rotation.x = Math.PI / 2;
          knees.get(part.name)!.rotation.x = -Math.PI / 2;
        } else if (part.name.endsWith("Arm")) joint.rotation.x = 0.6;
        else joint.rotation.x = 0;
      }
    },
  };
}

/** How far along its stride a figure is after walking `distance` metres. */
export function strideAfter(phase: number, distance: number): number {
  return (phase + (distance / STRIDE) * Math.PI * 2) % (Math.PI * 2);
}

const LIE_LIFT = 0.12 * FIGURE_SCALE; // metres: half the body's depth, so a fallen figure lies on the ground

/** Every pedestrian as a figure, one instanced mesh per body part, room for `capacity`. */
export function pedestrianLook(seed: number): Appearance {
  const id = Math.abs(seed) % 10;
  const a = defaultLook(id % 2 ? "Female" : "Male");
  a.build = choices.build[Math.floor(id / 2)];
  a.skin = choices.skin[(id * 5 + 2) % choices.skin.length];
  a.hair = (["Fade","Bob","Curls","Long","Crop","Bun","Swept","Plait","Afro","Ponytail"] as const)[id];
  a.dye = choices.dye[(id*3) % choices.dye.length];
  a.face = choices.face[id % choices.face.length];
  a.top = (["Polo","Baby tee","T-shirt","Varsity jacket","Field jacket","Hoodie","Shirt","Long sleeve tee","Jumper","Moto jacket"] as const)[id];
  a.legs = (["Chinos","Jeans","Joggers","Leggings","Cargo trousers"] as const)[id%5];
  a.topColour = choices.topColour[(id*7+2)%choices.topColour.length];
  a.legColour = (["Navy","Denim","Graphite","Black","Slate"] as const)[id%5];
  a.accessory = "None";
  return a;
}

export function createCrowd(capacity: number, detailed = eryri(), addClose?: (group: THREE.Group) => void) {
  const group = new THREE.Group();
  group.name = "crowd";
  const cap = Math.max(capacity, 1);
  const meshes = PARTS.map((part) => {
    const mesh = new THREE.InstancedMesh(shapeOf(part, detailed)(), new THREE.MeshStandardMaterial({ roughness: 0.85 }), cap);
    if (part.look === "coat" || part.look === "trousers") closeDetail(mesh.material, "twill");
    mesh.name = `crowd:${part.name}`;
    mesh.frustumCulled = false; // they move, so the mesh's bounds are never right for long
    group.add(mesh);
    return mesh;
  });
  // ERYRI: small things (eyes and brows, a beard, long hair, a hood, a zip, police caps and vests, boots, hands),
  // each moving with its part, drawn only on those within TRIM_NEAR (wardrobe.ts)
  const TRIM_NEAR = 42;
  // The native town renderer expects only instanced meshes in group. Close
  // figures use the player's skinned mover path, shared by both renderers.
  const profiles = Array.from({length:10}, (_, i) => pedestrianLook(i));
  const identity = new Int8Array(cap).fill(-1);
  const strides = new Map<number, ReturnType<typeof createLocomotion>>();
  const close = new Map<number, ReturnType<typeof buildHumanFigure>>();
  const candidates: { i: number; distance: number }[] = [];
  const selected = new Set<number>();
  const outfits: Outfit[] = [];
  const sizes = new Float32Array(cap*3);
  const proportion = new THREE.Vector3();
  const trim = (detailed ? accessories() : []).map((item) => {
    const mesh = new THREE.InstancedMesh(item.geometry, new THREE.MeshStandardMaterial({ roughness: 0.75, vertexColors: item.geometry.hasAttribute("color") }), cap);
    mesh.frustumCulled = false;
    mesh.name = "crowd:" + item.name;
    mesh.count = 0;
    group.add(mesh);
    return { mesh, source: meshes[PARTS.findIndex((p) => p.name === item.joint)], colour: item.colour };
  });
  const colour = new THREE.Color();
  // everyone's clothes, a colour per part: only those drawn are packed into the meshes, at the front, so
  // each figure's colours go with them into whichever place they're drawn in
  const clothes = new Float32Array(cap * PARTS.length * 3);
  /** Dress figure `i`: as police, a dealer, Dewi (`hairy`), or in clothes chosen by `seed` (by default its number). */
  const dress = (i: number, police: boolean, dealer = false, seed = i, hairy = false, service?: "army" | "raf") => {
    const id = addClose && !police && !service && !hairy && !dealer ? Math.abs(seed) % profiles.length : -1;
    identity[i] = id;
    const profile = profiles[id];
    const cloth = (look: Part["look"]) => {
      if (profile) {
        if (look === "skin") return tones[profile.skin];
        if (look === "hair") return hairDyes[profile.dye];
        return fabric[look === "coat" ? profile.topColour : profile.legColour];
      }
      if (service && (look === "coat" || look === "trousers"))
        return service === "army" ? (look === "coat" ? 0x656847 : 0x42482f) : (look === "coat" ? 0x506779 : 0x27394c);
      return colourFor(look, seed, police, dealer, hairy);
    };
    PARTS.forEach((part, k) => {
      colour.setHex(cloth(part.look));
      clothes.set([colour.r, colour.g, colour.b], (i * PARTS.length + k) * 3);
    });
    if (detailed || profile) {
      const long = profile ? profile.sex === "Female" : !police && !hairy && seed % 4 === 1;
      const width = profile ? [1,0.89,1.05,1.11,1.16][Math.floor(id/2)] * (long ? 0.92 : 1) : pick([0.87,0.94,1,1.06,1.14],seed,8);
      sizes.set([width,pick([0.92,0.96,1,1.04],seed,9),width],i*3);
      outfits[i] = {
        style: police ? 0 : pick([1,2,3,4,5,6],seed,10),
        hair: cloth("hair"),
        coat: cloth("coat"),
        skin: cloth("skin"),
        police: police && !service, long, beard: hairy || (!long && seed % 3 === 0), hood: dealer || (!police && seed % 2 === 0),
      };
    }
  };
  for (let i = 0; i < cap; i++) dress(i, false);
  for (const m of meshes) m.setColorAt(0, colour); // (makes the meshes' colour arrays)

  const phase = new Float32Array(cap);
  const lastX = new Float32Array(cap).fill(NaN);
  const lastZ = new Float32Array(cap).fill(NaN);
  const body = new THREE.Matrix4();
  const joint = new THREE.Matrix4();
  const swing = new THREE.Matrix4();
  const out = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const tip = new THREE.Quaternion();
  const one = new THREE.Vector3(FIGURE_SCALE, FIGURE_SCALE, FIGURE_SCALE);
  const sized = new THREE.Vector3(); // one figure's own size (Dewi's twice the rest)
  const up = new THREE.Vector3(0, 1, 0);
  const across = new THREE.Vector3(1, 0, 0);
  const forward = new THREE.Vector3(0, 0, 1);
  const spin = new THREE.Quaternion();
  const flail = new THREE.Matrix4();
  // a ragdoll turns about the middle of the body, not the feet (figures are drawn scaled)
  const centre = new THREE.Matrix4().makeTranslation(0, -0.9, 0);

  return {
    group,
    capacity: cap,
    dress,
    /** Pose everyone; those beyond `range` of the viewer are not drawn. Returns how many are drawn. */
    update(
      peds: Pedestrian[],
      graph: WalkGraph,
      groundHeight: (x: number, z: number) => number,
      viewerX: number,
      viewerZ: number,
      range: number,
      _dt: number,
    ): number {
      const count = Math.min(peds.length, cap);
      let drawn = 0;
      selected.clear();
      if (addClose) {
        for (const figure of close.values()) figure.group.visible = false;
        candidates.length = 0;
        const radius = Math.min(range, detailed ? 16 : 10);
        for (let i = 0; i < count; i++) {
          if (identity[i] < 0) continue;
          const p = pedestrianPoseInto(peds[i], graph, POSE);
          const distance = (p.x-viewerX)**2 + (p.z-viewerZ)**2;
          if (distance < radius*radius && !p.fallen && !p.rag) candidates.push({i,distance});
        }
        candidates.sort((a,b) => a.distance-b.distance);
        let made = false;
        for (const {i} of candidates) {
          const id = identity[i];
          let figure = close.get(id);
          if (figure?.group.visible) continue;
          if (!figure) {
            if (made) continue;
            made = true;
            figure = buildHumanFigure(id,true,true);
            strides.set(id,createLocomotion(figure));
            dressFigures(profiles[id],figure.group);
            close.set(id,figure);
            addClose(figure.group);
          }
          figure.group.visible = true;
          selected.add(i);
          if (selected.size >= (detailed ? 3 : 2)) break;
        }
      }
      for (const item of trim) item.mesh.count = 0;
      for (let i = 0; i < count; i++) {
        const pose = pedestrianPoseInto(peds[i], graph, POSE);
        const near = Math.hypot(pose.x - viewerX, pose.z - viewerZ) <= range;
        if (!near) {
          lastX[i] = NaN;
          continue;
        }
        const moved = Number.isNaN(lastX[i]) ? 0 : Math.hypot(pose.x - lastX[i], pose.z - lastZ[i]);
        if (moved < 3 && pose.fallen === 0) phase[i] = strideAfter(phase[i], moved);
        lastX[i] = pose.x;
        lastZ[i] = pose.z;
        if (selected.has(i)) {
          const f = close.get(identity[i])!;
          const dx = pose.x - f.group.position.x, dz = pose.z - f.group.position.z;
          f.group.position.set(pose.x, groundHeight(pose.x,pose.z), pose.z);
          f.group.rotation.y = pose.heading;
          f.group.scale.setScalar(peds[i].scale ?? 1);
          strides.get(identity[i])!(dx,dz,_dt,0,false,pose.heading);
          f.group.userData.drape();
          continue;
        }
        // drawn in the next place: their clothes go there with them
        const slot = drawn++;
        for (let k = 0; k < PARTS.length; k++) {
          const from = (i * PARTS.length + k) * 3;
          (meshes[k].instanceColor!.array as Float32Array).set(clothes.subarray(from, from + 3), slot * 3);
        }
        const rag = pose.rag;
        if (rag) {
          // a ragdoll: the body where it has been thrown, tumbled and rolled; the middle of the body at its height
          pos.set(rag.x, rag.y, rag.z);
          quat.copy(turn.setFromAxisAngle(up, rag.heading)).multiply(tip.setFromAxisAngle(across, rag.pitch)).multiply(spin.setFromAxisAngle(forward, rag.roll));
          body.compose(pos, quat, sized.copy(one).multiplyScalar(peds[i].scale ?? 1)).multiply(centre);
        } else {
          pos.set(pose.x, groundHeight(pose.x, pose.z) + LIE_LIFT * pose.fallen, pose.z);
          quat.copy(turn.setFromAxisAngle(up, pose.heading)).multiply(tip.setFromAxisAngle(across, (-Math.PI / 2) * pose.fallen));
          body.compose(pos, quat, sized.copy(one).multiplyScalar(peds[i].scale ?? 1));
        }
        if ((detailed || identity[i] >= 0) && !rag) body.scale(proportion.fromArray(sizes,i*3));
        const walking = pose.fallen === 0 && moved > 1e-4 ? 1 : 0;
        if (rag) {
          PARTS.forEach((part, k) => {
            joint.makeTranslation(part.pivot[0], part.pivot[1], part.pivot[2]);
            swing.makeRotationX(rag.limbs[k % rag.limbs.length].angle).multiply(flail.makeRotationZ(rag.limbs[(k + 3) % rag.limbs.length].angle * 0.5));
            out.multiplyMatrices(body, joint).multiply(swing);
            meshes[k].setMatrixAt(slot, out);
          });
        } else {
          // on their feet: each part is the body, moved to its pivot, swung about x. Written straight into the
          // instance arrays (the same matrices as body × translation × rotation, without building and multiplying
          // three a part: the Switch posed 80 people a frame in 2.5 ms that way)
          const b = body.elements;
          const sw = Math.sin(phase[i]) * walking;
          for (let k = 0; k < PARTS.length; k++) {
            const part = PARTS[k];
            const [px, py, pz] = part.pivot;
            const a = part.swing * sw * part.reach;
            const c = Math.cos(a), sn = Math.sin(a);
            const e = meshes[k].instanceMatrix.array as Float32Array;
            const o = slot * 16;
            e[o] = b[0]; e[o + 1] = b[1]; e[o + 2] = b[2]; e[o + 3] = b[3];
            e[o + 4] = c * b[4] + sn * b[8]; e[o + 5] = c * b[5] + sn * b[9]; e[o + 6] = c * b[6] + sn * b[10]; e[o + 7] = c * b[7] + sn * b[11];
            e[o + 8] = c * b[8] - sn * b[4]; e[o + 9] = c * b[9] - sn * b[5]; e[o + 10] = c * b[10] - sn * b[6]; e[o + 11] = c * b[11] - sn * b[7];
            e[o + 12] = b[0] * px + b[4] * py + b[8] * pz + b[12];
            e[o + 13] = b[1] * px + b[5] * py + b[9] * pz + b[13];
            e[o + 14] = b[2] * px + b[6] * py + b[10] * pz + b[14];
            e[o + 15] = b[3] * px + b[7] * py + b[11] * pz + b[15];
          }
        }
        // ERYRI: their details, on those near, each where its part is now
        if (trim.length && Math.hypot(pose.x - viewerX, pose.z - viewerZ) < TRIM_NEAR)
          for (const item of trim) {
            const tint = item.colour(outfits[i]);
            if (tint === undefined) continue;
            item.source.getMatrixAt(slot, out);
            item.mesh.setMatrixAt(item.mesh.count, out);
            item.mesh.setColorAt(item.mesh.count++, colour.setHex(tint));
          }
      }
      for (const m of meshes) {
        m.count = drawn;
        m.instanceMatrix.needsUpdate = true;
        m.instanceColor!.needsUpdate = true;
      }
      for (const { mesh } of trim)
        if (mesh.count) {
          mesh.instanceMatrix.needsUpdate = true;
          mesh.instanceColor!.needsUpdate = true;
        }
      return drawn + selected.size;
    },
  };
}
