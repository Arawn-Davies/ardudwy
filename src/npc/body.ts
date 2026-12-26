import * as T from "three";
import data from "./body.json";
import { bytesOf } from "./portraitMesh";

/**
 * The player's body: one surface from the jaw to the ankles (scripts/body/make_body.py, from MakeHuman's CC0 mesh), bent
 * by the figure's own joints, and what clothes are cut from: a sheet of cloth is the same surface held off the skin, and
 * a garment the part of it inside a line. The front is -Z, the right side +X, the sole at 0 and the hips at HIP.
 */
export type Sex = "Female" | "Male";
export type Build = "Regular" | "Slim" | "Athletic" | "Broad" | "Full";
export const HIP = 0.9;

/** The bones, then halfway ones at the joints that bend far, each turned half as much: they keep an elbow's or a hip's thickness. */
export const BONES = ["torso", "head", "rightArm", "rightForearm", "rightThigh", "rightShin", "rightFoot", "leftArm", "leftForearm", "leftThigh", "leftShin", "leftFoot"] as const;
const HINGES: [number, number][] = [[0, 2], [2, 3], [0, 4], [4, 5], [0, 7], [7, 8], [0, 9], [9, 10]];
const CHEST = BONES.length + HINGES.length;
const COUNT = CHEST + 1;
export const BONE_COUNT = COUNT;

export type At = { shoulder: number[]; elbow: number[]; wrist: number[]; chest: number[]; knee: number[] };
export type Form = {
  sex: Sex;
  at: At;
  /** The mesh as it was modelled (3 a point), and smoothed (`skin`, with its normals and triangles). */
  cage: Float32Array;
  skin: Float32Array;
  normal: Float32Array;
  index: Uint32Array;
  /** The triangles, and the ring of them past each end that only the shading and cloth use. */
  whole: Uint32Array;
  /** Which way the modelled mesh faces at each of its points. */
  facing: Float32Array;
  bone: Uint8Array;
  share: Float32Array;
  /** How much of each point goes with an arm (0 to 1), and how far down it that is from the shoulder. */
  arm: Float32Array;
  reach: Float32Array;
  /** The armpit's height above the hips. */
  pit: number;
  /** Its size at a height above the hips, without the arms: half its width, and its front (-) and back. */
  girth: (y: number) => [width: number, front: number, back: number];
  /** How much fuller than an oval of that size a thigh is there, between front and side. */
  full: (y: number) => number;
};

/** The mesh's quads, whole (the half that's kept, and its mirror image), and how one smoothing pass splits them. */
function topology() {
  const half = data.points, words = (s: string) => { const b = bytesOf(s); return new Uint16Array(b.buffer, b.byteOffset, b.length / 2); };
  const quad = words(data.quad), middle = words(data.middle), weights = bytesOf(data.weight);
  const twin = new Uint16Array(half);
  let n = half;
  const isMiddle = new Uint8Array(half);
  for (const m of middle) isMiddle[m] = 1;
  for (let i = 0; i < half; i++) twin[i] = isMiddle[i] ? i : n++;
  const real = data.quads - data.ghosts, Q = data.quads * 2, quads = new Uint32Array(Q * 4);
  const put = (at: number, q: number, mirrored: boolean) => { for (let k = 0; k < 4; k++) quads[4 * at + k] = mirrored ? twin[quad[4 * q + k]] : quad[4 * q + 3 - k]; };
  for (let q = 0; q < real; q++) { put(q, q, false); put(real + q, q, true); }
  for (let q = real; q < data.quads; q++) { put(real + q, q, false); put(data.quads + q, q, true); }
  return { ...net(quads, n), half, twin, realFine: real * 2 * 4 * 6, weights };
}
/** How a mesh of quads is joined up, and the triangles one smoothing pass makes of it. */
function net(quads: Uint32Array, n: number) {
  const Q = quads.length / 4;
  // the edges, each with the one or two quads beside it
  const edges = new Map<number, number>(), ends: number[] = [], sides: number[] = [], edgeOf = new Uint32Array(Q * 4);
  for (let q = 0; q < Q; q++) for (let k = 0; k < 4; k++) {
    const a = quads[4 * q + k], b = quads[4 * q + ((k + 1) % 4)], key = a < b ? a * n + b : b * n + a;
    let e = edges.get(key);
    if (e === undefined) { edges.set(key, (e = ends.length / 2)); ends.push(a, b); sides.push(q, -1); } else sides[2 * e + 1] = q;
    edgeOf[4 * q + k] = e;
  }
  const E = ends.length / 2, fine = new Uint32Array(Q * 6 * 4);
  for (let q = 0, i = 0; q < Q; q++) for (let k = 0; k < 4; k++) {
    const a = quads[4 * q + k], b = n + edgeOf[4 * q + k], c = n + E + q, d = n + edgeOf[4 * q + ((k + 3) % 4)];
    fine[i++] = a; fine[i++] = b; fine[i++] = c; fine[i++] = a; fine[i++] = c; fine[i++] = d;
  }
  const valence = new Uint8Array(n), around = new Uint8Array(n), border = new Uint8Array(n);
  for (const p of quads) valence[p]++;
  for (let e = 0; e < E; e++) for (const p of [ends[2 * e], ends[2 * e + 1]]) { around[p]++; if (sides[2 * e + 1] < 0) border[p] = 1; }
  return { n, E, Q, quads, edges, ends: Uint32Array.from(ends), sides: Int32Array.from(sides), fine, valence, around, border };
}
type Net = ReturnType<typeof net>;
let made: ReturnType<typeof topology> | undefined;
const mesh = () => (made ??= topology());

/** One Catmull-Clark pass over values held `dim` to a point: the points, then the edges', then the quads'. */
function smooth(X: Float32Array, dim: number, on: Net = mesh()): Float32Array {
  const { n, E, Q, quads, ends, sides, valence, around, border } = on;
  const out = new Float32Array((n + E + Q) * dim), face = (n + E) * dim;
  const facing = new Float32Array(n * dim), edging = new Float32Array(n * dim);
  for (let q = 0; q < Q; q++) for (let d = 0; d < dim; d++) {
    const a = quads[4 * q], b = quads[4 * q + 1], c = quads[4 * q + 2], e = quads[4 * q + 3];
    const v = (X[a * dim + d] + X[b * dim + d] + X[c * dim + d] + X[e * dim + d]) / 4;
    out[face + q * dim + d] = v;
    facing[a * dim + d] += v; facing[b * dim + d] += v; facing[c * dim + d] += v; facing[e * dim + d] += v;
  }
  for (let e = 0; e < E; e++) {
    const a = ends[2 * e], b = ends[2 * e + 1], p = sides[2 * e], q = sides[2 * e + 1];
    for (let d = 0; d < dim; d++) {
      const mid = (X[a * dim + d] + X[b * dim + d]) / 2;
      out[(n + e) * dim + d] = q < 0 ? mid : (2 * mid + out[face + p * dim + d] + out[face + q * dim + d]) / 4;
      // (at an open edge only the edge itself shapes it)
      if (border[a] === 0 || q < 0) edging[a * dim + d] += mid;
      if (border[b] === 0 || q < 0) edging[b * dim + d] += mid;
    }
  }
  for (let i = 0; i < n; i++) {
    const v = valence[i], m = around[i];
    for (let d = 0; d < dim; d++) {
      const k = i * dim + d;
      out[k] = !v ? X[k] : border[i] ? (edging[k] + 2 * X[k]) / 4 : (facing[k] / v + (2 * edging[k]) / m + (v - 3) * X[k]) / v;
    }
  }
  return out;
}

function normalsOf(p: Float32Array, index: Uint32Array | number[], n = p.length / 3): Float32Array {
  const out = new Float32Array(n * 3);
  for (let i = 0; i < index.length; i += 3) {
    const a = 3 * index[i], b = 3 * index[i + 1], c = 3 * index[i + 2];
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    out[a] += x; out[a + 1] += y; out[a + 2] += z; out[b] += x; out[b + 1] += y; out[b + 2] += z; out[c] += x; out[c + 1] += y; out[c + 2] += z;
  }
  for (let i = 0; i < n * 3; i += 3) {
    const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1;
    out[i] /= l; out[i + 1] /= l; out[i + 2] /= l;
  }
  return out;
}

/** The four bones each smoothed point goes with, and its share of each: the same whoever it is. */
function skinning() {
  const { n, half, twin, weights } = mesh(), J = 7, B = BONES.length;
  const whole = new Float32Array(n * B);
  for (let i = 0; i < half; i++) for (const [at, first] of [[i, 2], [twin[i], 7]] as const) {
    const w = (j: number) => weights[J * i + j] / 255;
    whole[at * B] = w(0);
    whole[at * B + 1] = w(1);
    for (let j = 0; j < 5; j++) whole[at * B + first + j] = w(2 + j);
  }
  const all = smooth(whole, B), m = all.length / B, bone = new Uint8Array(4 * m), share = new Float32Array(4 * m), arm = new Float32Array(m);
  const w = new Float32Array(COUNT);
  for (let i = 0; i < m; i++) {
    w.fill(0);
    for (let j = 0; j < B; j++) w[j] = all[i * B + j];
    arm[i] = w[2] + w[3] + w[7] + w[8];
    HINGES.forEach(([a, b], h) => {
      const both = Math.min(w[a], w[b]);
      w[B + h] = 2 * both;
      w[a] -= both;
      w[b] -= both;
    });
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      let best = 0;
      for (let j = 1; j < COUNT; j++) if (w[j] > w[best]) best = j;
      bone[4 * i + k] = best;
      share[4 * i + k] = Math.max(0, w[best]);
      sum += share[4 * i + k];
      w[best] = -1;
    }
    for (let k = 0; k < 4; k++) share[4 * i + k] /= sum;
  }
  return { bone, share, arm };
}
let skinned: ReturnType<typeof skinning> | undefined;

/** The modelled mesh's own triangles. */
function flat({ Q, quads }: Net) {
  const tri = new Uint32Array(Q * 6);
  for (let q = 0, i = 0; q < Q; q++) for (const k of [0, 1, 2, 0, 2, 3]) tri[i++] = quads[4 * q + k];
  return tri;
}

const forms = new Map<string, Form>();
export function bodyForm(sex: Sex, build: Build): Form {
  const key = `${sex.toLowerCase()} ${build}` as keyof typeof data.shape;
  const had = forms.get(key);
  if (had) return had;
  const { n, half, twin, fine, realFine, weights } = mesh(), raw = bytesOf(data.shape[key]), shape = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
  const at = { ...data.at[key], knee: [0.1, HIP / 2, 0] } as At, cage = new Float32Array(3 * n), [cx, cy] = at.chest;
  for (let i = 0; i < half; i++) {
    const y = shape[3 * i + 1] / 20000 + HIP;
    let x = shape[3 * i] / 20000, z = shape[3 * i + 2] / 20000;
    // Shape the rest mesh before subdivision so fitted clothing follows the same curves.
    if (sex === "Female") {
      const body = 1 - (weights[7 * i + 2] + weights[7 * i + 3]) / 255;
      const hip = body * Math.exp(-(((y - HIP + 0.014) / 0.155) ** 2));
      const waist = body * Math.exp(-(((y - HIP - 0.19) / 0.092) ** 2));
      x *= 1 + 0.025 * hip - 0.045 * waist;
      z *= 1 - 0.025 * waist;
      // Carry the added depth into the upper thigh before tapering towards the knee.
      const seat = body * T.MathUtils.smoothstep(y - HIP, -0.405, -0.095)
        * (1 - T.MathUtils.smoothstep(y - HIP, -0.015, 0.215));
      z += 0.048 * seat * T.MathUtils.smoothstep(z, -0.05, 0.048);
      if (z < 0.03 && y > 1.04 && y < 1.55) {
        const fullness = Math.exp(-(((x - cx * 0.8) / 0.082) ** 2 + ((y - cy + 0.014) / 0.08) ** 2));
        z -= body * (0.044 * fullness + 0.035 * Math.exp(-(((y - cy + 0.012) / 0.099) ** 2)))
          * T.MathUtils.smoothstep(0.03 - z, 0, 0.135);
      }
    }
    cage.set([x, y, z], 3 * i);
    cage.set([-x, y, z], 3 * twin[i]);
  }
  // (a plain chest: what's worn over it should show its shape and nothing else)
  const { ends, around } = mesh(), sum = new Float32Array(3 * n), plain: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const w = 1 - T.MathUtils.smoothstep(Math.hypot(Math.abs(cage[3 * i]) - cx, cage[3 * i + 1] - cy), 0.022, 0.045);
    if (cage[3 * i + 2] < 0 && w > 0) plain.push([i, w * 0.6]);
  }
  for (let pass = 0; pass < 12; pass++) {
    sum.fill(0);
    for (let e = 0; e < ends.length; e += 2) for (let d = 0; d < 3; d++) { sum[3 * ends[e] + d] += cage[3 * ends[e + 1] + d]; sum[3 * ends[e + 1] + d] += cage[3 * ends[e] + d]; }
    for (const [i, w] of plain) for (let d = 0; d < 3; d++) cage[3 * i + d] += w * (sum[3 * i + d] / around[i] - cage[3 * i + d]);
  }
  const skin = smooth(cage, 3), s = (skinned ??= skinning()), reach = new Float32Array(skin.length / 3);
  const down = (a: number[], b: number[]) => { const d = b.map((v, k) => v - a[k]), l = Math.hypot(...d); return { d: d.map((v) => v / l), l }; };
  const upper = down(at.shoulder, at.elbow), lower = down(at.elbow, at.wrist);
  for (let i = 0; i < reach.length; i++) {
    const p = [Math.abs(skin[3 * i]), skin[3 * i + 1], skin[3 * i + 2]];
    const along = p.reduce((t, v, k) => t + (v - at.shoulder[k]) * upper.d[k], 0), past = p.reduce((t, v, k) => t + (v - at.elbow[k]) * lower.d[k], 0);
    reach[i] = T.MathUtils.lerp(along, upper.l + past, T.MathUtils.smoothstep(along, upper.l - 0.06, upper.l + 0.06));
  }
  let pit = Infinity;
  for (let i = 0; i < reach.length; i++) if (s.arm[i] > 0.33 && s.arm[i] < 0.67) pit = Math.min(pit, skin[3 * i + 1] - HIP);
  // where the surface crosses each of a run of heights (its points alone leave gaps between them)
  const LOW = -0.84, STEP = 0.012, ROWS = 131, rows = Array.from({ length: ROWS }, (): [number, number, number] => [0, Infinity, -Infinity]), across: number[] = [];
  for (let i = 0; i < realFine; i++) {
    const a = fine[i], b = fine[i % 3 === 2 ? i - 2 : i + 1], ya = (skin[3 * a + 1] - HIP - LOW) / STEP, yb = (skin[3 * b + 1] - HIP - LOW) / STEP;
    // (each edge once, going up)
    if (ya >= yb || s.arm[a] > 0.4 || s.arm[b] > 0.4) continue;
    for (let k = Math.max(0, Math.ceil(ya)); k < yb && k < ROWS; k++) {
      const t = (k - ya) / (yb - ya), x = Math.abs(skin[3 * a] + (skin[3 * b] - skin[3 * a]) * t), z = skin[3 * a + 2] + (skin[3 * b + 2] - skin[3 * a + 2]) * t, row = rows[k];
      if (x > row[0]) row[0] = x;
      if (z < row[1]) row[1] = z;
      if (z > row[2]) row[2] = z;
      if (k >= 20 && k <= 71 && x > 0.1) across.push(k, x - 0.1, z);
    }
  }
  const girth = (y: number): [number, number, number] => {
    const u = T.MathUtils.clamp((y - LOW) / STEP, 0, ROWS - 1.001), k = Math.floor(u), t = u - k;
    return [0, 1, 2].map((i) => rows[k][i] * (1 - t) + rows[k + 1][i] * t) as [number, number, number];
  };
  const fuller = new Float32Array(ROWS + 1);
  for (let i = 0; i < across.length; i += 3) {
    const k = across[i], [w, f, b] = rows[k], z = across[i + 2], u = across[i + 1] / (w - 0.1), v = z / (z < 0 ? f : b), sharp = Math.sin(2 * Math.atan2(v, u)) ** 2;
    if (sharp > 0.4) fuller[k] = Math.max(fuller[k], (Math.hypot(u, v) - 1) / sharp);
  }
  const full = (y: number) => { const u = T.MathUtils.clamp((y - LOW) / STEP, 0, ROWS - 1), k = Math.floor(u); return Math.max(fuller[k], fuller[k + 1]); };
  // where the ankles are, for the feet: the middle of the leg just over them
  let x0 = Infinity, x1 = 0, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < reach.length; i++) if (skin[3 * i] > 0 && s.arm[i] < 0.4 && Math.abs(skin[3 * i + 1] - 0.12) < 0.012) {
    x0 = Math.min(x0, skin[3 * i]); x1 = Math.max(x1, skin[3 * i]); z0 = Math.min(z0, skin[3 * i + 2]); z1 = Math.max(z1, skin[3 * i + 2]);
  }
  at.knee = [(x0 + x1) / 2, HIP / 2, (z0 + z1) / 2];
  const rig = { ...s, bone: s.bone.slice(), share: s.share.slice() };
  // The shared jaw boundary must transform exactly like the rigid face.
  // Fade the correction down the neck so the shoulders retain their pose.
  const neck = [...new Set(rim(fine.subarray(0,realFine)))].filter(k=>skin[3*k+1]>1.45);
  for (let i=0;i<reach.length;i++) {
    const k=4*i;
    if (skin[3*i+1]<1.41 || Math.abs(skin[3*i])>0.11) continue;
    let near=0.045;
    for (const v of neck) near=Math.min(near,Math.hypot(skin[3*i]-skin[3*v],skin[3*i+1]-skin[3*v+1],skin[3*i+2]-skin[3*v+2]));
    if (near>=0.045) continue;
    const blend=1-T.MathUtils.smoothstep(near,0,0.045);
    const slot=rig.bone[k]===1 ? k : k+1;
    if (rig.bone[slot]!==1 && near>0) continue;
    rig.bone[slot]=1;
    for (let b=k;b<k+4;b++) rig.share[b]*=1-blend;
    rig.share[slot]+=blend;
  }
  if (sex === "Female") for (let i = 0; i < reach.length; i++) {
    const k = i * 4;
    if (rig.bone[k] !== 0 || rig.share[k+3] > 0) continue;
    const region = T.MathUtils.smoothstep(-skin[3*i+2], 0.045, 0.15)
      * (1 - T.MathUtils.smoothstep(Math.abs(skin[3*i+1] - cy), 0.025, 0.135));
    if (!region) continue;
    const weight = rig.share[k] * region;
    rig.share[k] -= weight;
    rig.bone[k+3] = CHEST;
    rig.share[k+3] = weight;
  }
  const form: Form = { facing: normalsOf(cage, flat(mesh())), pit, girth, full, sex, at, cage, skin, normal: normalsOf(skin, fine), index: fine.subarray(0, realFine), whole: fine, ...rig, reach };
  forms.set(key, form);
  return form;
}

// ---------------------------------------------------------------- cloth

/** Where a point of cloth lies on the body: from the middle, above the hips, back; how much it's the arm's, how far down it. Over nought is inside. */
export type Field = (x: number, y: number, z: number, arm: number, reach: number) => number;
/** Where a field can be over nought at all, to look no further: heights above the hips, and no further back than. */
export type Box = { low?: number; high?: number; back?: number };

/** The parts of the body clothes are cut from (none reaches the hands): cutting a collar needn't look at the legs. */
export type Part = "all" | "upper" | "lower" | "neck" | "hips";
type Sheet = Net & { points: Uint32Array };
const sheets = new Map<Part, Sheet>();
function sheet(part: Part): Sheet {
  const had = sheets.get(part);
  if (had) return had;
  const whole = mesh(), { skin, arm, reach, at } = bodyForm("Female", "Regular"), hand = reachOf(at) + 0.04;
  if (part === "all") { const own = { ...whole, points: Uint32Array.from(arm, (_, i) => i) }; sheets.set(part, own); return own; }
  const within = (i: number) => {
    const y = skin[3 * i + 1] - HIP;
    return (arm[i] < 0.5 || reach[i] < hand) && (part === "upper" ? y > -0.17 && (arm[i] > 0.5 || y > -0.14) : part === "neck" ? y > 0.3 && arm[i] < 0.8 : arm[i] < 0.6 && y < 0.24 && (part === "lower" || y > -0.24));
  };
  const own = new Map<number, number>(), points: number[] = [], quads: number[] = [], from: number[] = [];
  for (let q = 0; q < whole.Q; q++) {
    const k = [0, 1, 2, 3].map((j) => whole.quads[4 * q + j]);
    if (!k.every(within)) continue;
    from.push(q);
    for (const p of k) { let i = own.get(p); if (i === undefined) { own.set(p, (i = points.length)); points.push(p); } quads.push(i); }
  }
  const made = net(Uint32Array.from(quads), points.length), n = whole.n;
  for (let e = 0; e < made.E; e++) { const a = points[made.ends[2 * e]], b = points[made.ends[2 * e + 1]]; points.push(n + whole.edges.get(a < b ? a * n + b : b * n + a)!); }
  for (const q of from) points.push(n + whole.E + q);
  const out = { ...made, points: Uint32Array.from(points) };
  sheets.set(part, out);
  return out;
}
/** The body's own triangles: the hands, and the rest of it. */
let apart: { hands: Uint32Array; rest: Uint32Array } | undefined;
export function handsApart() {
  if (apart) return apart;
  const { arm, reach, at, index } = bodyForm("Female", "Regular"), hand = reachOf(at) + 0.02, hands: number[] = [], rest: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    let own = rest;
    if ([0, 1, 2].every((k) => arm[index[i + k]] > 0.5 && reach[index[i + k]] > hand)) own = hands;
    own.push(index[i], index[i + 1], index[i + 2]);
  }
  return (apart = { hands: Uint32Array.from(hands), rest: Uint32Array.from(rest) });
}
/** An arm's length, from the shoulder to the wrist. */
export const reachOf = ({ shoulder: s, elbow: e, wrist: w }: At) => { const d = (p: number[], q: number[]) => Math.hypot(...p.map((v, i) => v - q[i])); return d(s, e) + d(e, w); };

/** Points shared by however many pieces of cloth, growing as they're cut. */
export class Pool {
  count: number;
  constructor(public at: Float32Array, public normal: Float32Array, public arm: Float32Array, public reach: Float32Array, public bone: Uint8Array, public share: Float32Array) { this.count = arm.length; }
  private grow() {
    const more = <A extends Float32Array | Uint8Array>(a: A): A => { const b = new (a.constructor as new (n: number) => A)(Math.ceil(a.length * 1.5) + 1024 * (a.length / this.count)); b.set(a); return b; };
    this.at = more(this.at); this.normal = more(this.normal); this.arm = more(this.arm); this.reach = more(this.reach); this.bone = more(this.bone); this.share = more(this.share);
  }
  add(x: number, y: number, z: number, nx: number, ny: number, nz: number, like?: number, bone = 0) {
    if (this.count + 1 >= this.arm.length) this.grow();
    const i = this.count++, { at, normal, share } = this;
    at[3 * i] = x; at[3 * i + 1] = y; at[3 * i + 2] = z;
    normal[3 * i] = nx; normal[3 * i + 1] = ny; normal[3 * i + 2] = nz;
    if (like === undefined) { this.bone[4 * i] = bone; share[4 * i] = 1; share[4 * i + 1] = share[4 * i + 2] = share[4 * i + 3] = 0; }
    else {
      this.arm[i] = this.arm[like];
      this.reach[i] = this.reach[like];
      for (let k = 0; k < 4; k++) { this.bone[4 * i + k] = this.bone[4 * like + k]; share[4 * i + k] = share[4 * like + k]; }
    }
    return i;
  }
  /** A point `t` of the way from `a` to `b`. */
  between(a: number, b: number, t: number) {
    const mix = (from: Float32Array, size: number, i: number) => from[size * a + i] + (from[size * b + i] - from[size * a + i]) * t;
    const nx = mix(this.normal, 3, 0), ny = mix(this.normal, 3, 1), nz = mix(this.normal, 3, 2), l = Math.hypot(nx, ny, nz) || 1;
    const i = this.add(mix(this.at, 3, 0), mix(this.at, 3, 1), mix(this.at, 3, 2), nx / l, ny / l, nz / l, a);
    this.arm[i] = mix(this.arm, 1, 0);
    this.reach[i] = mix(this.reach, 1, 0);
    const { bone, share } = this, bones: number[] = [], much: number[] = [];
    for (let e = 0; e < 8; e++) {
      const p = e < 4 ? 4 * a + e : 4 * b + e - 4, w = share[p] * (e < 4 ? 1 - t : t);
      if (w <= 0) continue;
      const had = bones.indexOf(bone[p]);
      if (had < 0) { bones.push(bone[p]); much.push(w); } else much[had] += w;
    }
    while (bones.length > 4) { const least = much.indexOf(Math.min(...much)); bones.splice(least, 1); much.splice(least, 1); }
    const sum = much.reduce((s, w) => s + w, 0);
    for (let k = 0; k < 4; k++) { bone[4 * i + k] = bones[k] ?? 0; share[4 * i + k] = (much[k] ?? 0) / sum; }
    return i;
  }
}

/** The body itself, to cut what shows from. */
export const bare = (form: Form): Pool => new Pool(form.skin.slice(), form.normal.slice(), form.arm.slice(), form.reach.slice(), form.bone.slice(), form.share.slice());

/**
 * The body's surface, `ease` metres off the skin at each point, hanging straighter across its hollows the more it's `loose`
 * (0 to 20); below `fall`, a height above the hips, each leg of it hangs straight down whatever's inside.
 */
export function cloth(form: Form, part: Part, ease: Field, loose = 0, crease?: Field, fall?: number): { pool: Pool; faces: Uint32Array } {
  // on the modelled mesh, then smoothed: the points there are the smoothed mesh's first
  const on = sheet(part), { n, ends, E, fine, points } = on, { skin, cage, facing } = form;
  const p = new Float32Array(3 * n), was = new Float32Array(3 * n), normal = new Float32Array(3 * n), off = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = points[i], out = (off[i] = ease(skin[3 * k], skin[3 * k + 1] - HIP, skin[3 * k + 2], form.arm[k], form.reach[k]));
    for (let a = 0; a < 3; a++) p[3 * i + a] = (was[3 * i + a] = cage[3 * k + a]) + (normal[3 * i + a] = facing[3 * k + a]) * out;
  }
  const { around: count, border } = on, sum = new Float32Array(3 * n);
  // (however close it fits, it goes straight across the navel)
  const across = new Uint8Array(n);
  let dents = 0;
  for (let i = 0; i < n; i++) if (Math.abs(was[3 * i]) < 0.035 && was[3 * i + 2] < 0 && was[3 * i + 1] > HIP + 0.1 && was[3 * i + 1] < HIP + 0.25) { across[i] = 1; dents = 10; }
  for (let pass = 0; pass < Math.max(loose, dents); pass++) {
    sum.fill(0);
    for (let e = 0; e < E; e++) {
      const a = 3 * ends[2 * e], b = 3 * ends[2 * e + 1];
      sum[a] += p[b]; sum[a + 1] += p[b + 1]; sum[a + 2] += p[b + 2]; sum[b] += p[a]; sum[b + 1] += p[a + 1]; sum[b + 2] += p[a + 2];
    }
    for (let i = 0; i < n; i++) {
      if (border[i] || (pass >= loose && !across[i])) continue;
      const j = 3 * i, c = count[i];
      const x = (p[j] += 0.5 * (sum[j] / c - p[j])), y = (p[j + 1] += 0.5 * (sum[j + 1] / c - p[j + 1])), z = (p[j + 2] += 0.5 * (sum[j + 2] / c - p[j + 2]));
      const short = off[i] - (x - was[j]) * normal[j] - (y - was[j + 1]) * normal[j + 1] - (z - was[j + 2]) * normal[j + 2];
      // (never nearer the skin than it was)
      if (short > 0) { p[j] = x + normal[j] * short; p[j + 1] = y + normal[j + 1] * short; p[j + 2] = z + normal[j + 2] * short; }
    }
  }
  if (fall !== undefined) for (const side of [-1, 1]) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < 3 * n; i += 3) if (p[i] * side > 0 && Math.abs(p[i + 1] - HIP - fall) < 0.02) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 2]); z1 = Math.max(z1, p[i + 2]); }
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2, wide = (x1 - x0) / 2, deep = (z1 - z0) / 2;
    for (let i = 0; i < 3 * n; i += 3) {
      const down = T.MathUtils.smoothstep(fall + HIP - p[i + 1], -0.03, 0.03);
      if (p[i] * side <= 0 || !down) continue;
      const u = (p[i] - x) / wide, v = (p[i + 2] - z) / deep, l = Math.hypot(u, v) || 1;
      p[i] += (x + (u / l) * wide - p[i]) * down;
      p[i + 2] += (z + (v / l) * deep - p[i + 2]) * down;
    }
  }
  const at = smooth(p, 3, on), m = points.length, arm = new Float32Array(m), reach = new Float32Array(m), bone = new Uint8Array(4 * m), share = new Float32Array(4 * m);
  for (let i = 0; i < m; i++) {
    const k = points[i];
    // Subdivision can pull fabric inward at tight curves. Preserve at least
    // half its allowance on the finished surface before adding creases.
    if (loose && fall === undefined) {
      const a = 3*i, b = 3*k;
      const gap = (at[a]-skin[b])*form.normal[b] + (at[a+1]-skin[b+1])*form.normal[b+1] + (at[a+2]-skin[b+2])*form.normal[b+2];
      const floor = 0.5 * ease(skin[b], skin[b+1]-HIP, skin[b+2], form.arm[k], form.reach[k]);
      if (floor > 0 && gap < floor) for (let j=0; j<3; j++) at[a+j] += (floor-gap)*form.normal[b+j];
    }
    arm[i] = form.arm[k];
    reach[i] = form.reach[k];
    for (let j = 0; j < 4; j++) { bone[4 * i + j] = form.bone[4 * k + j]; share[4 * i + j] = form.share[4 * k + j]; }
    if (!crease) continue;
    const c = crease(skin[3 * k], skin[3 * k + 1] - HIP, skin[3 * k + 2], arm[i], reach[i]);
    for (let j = 0; j < 3; j++) at[3 * i + j] += form.normal[3 * k + j] * c;
  }
  return { pool: new Pool(at, normalsOf(at, fine), arm, reach, bone, share), faces: fine };
}

/** What `field` is at each point of `faces` (never quite nought). */
function values(pool: Pool, faces: Uint32Array, field: Field, { low = -Infinity, high = Infinity, back = Infinity }: Box): Float32Array {
  const v = new Float32Array(pool.count), done = new Uint8Array(pool.count), { at, arm, reach } = pool;
  for (let i = 0; i < faces.length; i++) {
    const k = faces[i];
    if (done[k]) continue;
    done[k] = 1;
    const y = at[3 * k + 1] - HIP, z = at[3 * k + 2];
    // (a little beyond the box too: a triangle's cut where its corners' own values say)
    v[k] = y < low - 0.04 || y > high + 0.04 || z > back + 0.04 ? -1 : field(at[3 * k], y, z, arm[k], reach[k]) || 1e-7;
  }
  return v;
}

/**
 * Cut `faces` along the line where `field` is nought: what's `inside` (over it), what's `outside`, and the cut itself,
 * two points at a time, the inside on its left.
 */
export function cut(pool: Pool, faces: Uint32Array, field: Field, box: Box = {}): { inside: Uint32Array; outside: Uint32Array; edge: number[] } {
  const v = values(pool, faces, field, box), edge: number[] = [], across = new Map<number, number>();
  const inside = new Uint32Array(faces.length * 2), outside = new Uint32Array(faces.length * 2);
  let into = 0, outOf = 0;
  const meet = (a: number, b: number) => {
    const key = Math.min(a, b) * 4194304 + Math.max(a, b);
    let k = across.get(key);
    if (k === undefined) across.set(key, (k = pool.between(a, b, v[a] / (v[a] - v[b]))));
    return k;
  };
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i], b = faces[i + 1], c = faces[i + 2], ups = (v[a] > 0 ? 1 : 0) + (v[b] > 0 ? 1 : 0) + (v[c] > 0 ? 1 : 0);
    if (ups === 0) { outside[outOf++] = a; outside[outOf++] = b; outside[outOf++] = c; continue; }
    if (ups === 3) { inside[into++] = a; inside[into++] = b; inside[into++] = c; continue; }
    // the corner on its own, and the other two after it
    const one = v[a] > 0 === (ups === 1) ? 0 : v[b] > 0 === (ups === 1) ? 1 : 2;
    const p = one === 0 ? a : one === 1 ? b : c, q = one === 0 ? b : one === 1 ? c : a, r = one === 0 ? c : one === 1 ? a : b, m = meet(p, q), n = meet(p, r);
    if (ups === 1) {
      inside[into++] = p; inside[into++] = m; inside[into++] = n;
      outside[outOf++] = m; outside[outOf++] = q; outside[outOf++] = r; outside[outOf++] = m; outside[outOf++] = r; outside[outOf++] = n;
      edge.push(m, n);
    } else {
      outside[outOf++] = p; outside[outOf++] = m; outside[outOf++] = n;
      inside[into++] = m; inside[into++] = q; inside[into++] = r; inside[into++] = m; inside[into++] = r; inside[into++] = n;
      edge.push(n, m);
    }
  }
  return { inside: inside.slice(0, into), outside: outside.slice(0, outOf), edge };
}

/** `faces` parted into even stripes, however narrow: `inside` within `half` of each whole number of `phase`, exactly. */
export function stripes(pool: Pool, faces: Uint32Array, phase: Field, half: number): { inside: Uint32Array; outside: Uint32Array } {
  const v = values(pool, faces, phase, {}), known = new Map<string, number>(), into: number[] = [], out: number[] = [];
  // the lines between them: 2k is the near side of stripe k, 2k + 1 its far side
  const line = (j: number) => (j & 1 ? (j - 1) / 2 + half : j / 2 - half);
  const at = (a: number, b: number, j: number) => {
    const p = Math.min(a, b), q = Math.max(a, b), key = `${p} ${q} ${j}`;
    let k = known.get(key);
    if (k === undefined) known.set(key, (k = pool.between(p, q, (line(j) - v[p]) / (v[q] - v[p]))));
    return k;
  };
  for (let i = 0; i < faces.length; i += 3) {
    const t = [faces[i], faces[i + 1], faces[i + 2]], least = Math.min(v[t[0]], v[t[1]], v[t[2]]), most = Math.max(v[t[0]], v[t[1]], v[t[2]]);
    let j = 2 * Math.floor(least + half);
    if (line(j + 1) <= least) j++;
    // between line j and the next, and so on up
    for (; line(j) < most; j++) {
      const lo = line(j), hi = line(j + 1), shape: number[] = [];
      for (let k = 0; k < 3; k++) {
        const a = t[k], b = t[(k + 1) % 3], up = v[b] > v[a];
        if (v[a] >= lo && v[a] <= hi) shape.push(a);
        const first = up ? j : j + 1, then = up ? j + 1 : j;
        for (const edge of [first, then]) if ((v[a] - line(edge)) * (v[b] - line(edge)) < 0) shape.push(at(a, b, edge));
      }
      const own = j & 1 ? out : into;
      for (let k = 2; k < shape.length; k++) own.push(shape[0], shape[k - 1], shape[k]);
    }
  }
  return { inside: Uint32Array.from(into), outside: Uint32Array.from(out) };
}

/** The open edge round some faces, two points at a time, the faces on its left. */
export function rim(faces: Uint32Array): number[] {
  const open = new Map<number, [number, number]>();
  for (let i = 0; i < faces.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = faces[i + k], b = faces[i + ((k + 1) % 3)];
    if (!open.delete(b * 4194304 + a)) open.set(a * 4194304 + b, [a, b]);
  }
  return [...open.values()].flat();
}

/**
 * How far out the cloth goes all round, at heights above the hips from `low` up in `step`s: from the middle, at each of
 * `ROUND` even turns from the right side by way of the back. (What a skirt's sewn to, or lies over.)
 */
export const ROUND = 96;
/** How far out a straight piece of the way round is, at each turn it crosses: the most of that and what's there. */
export function reachAlong(x0: number, z0: number, x1: number, z1: number, into: Float32Array, row = 0) {
  const from = Math.atan2(z0, x0) * (ROUND / (2 * Math.PI)), dx = x1 - x0, dz = z1 - z0;
  let to = Math.atan2(z1, x1) * (ROUND / (2 * Math.PI));
  if (to - from > ROUND / 2) to -= ROUND; else if (from - to > ROUND / 2) to += ROUND;
  for (let k = Math.ceil(Math.min(from, to)); k <= Math.max(from, to); k++) {
    const u = Math.cos((k * 2 * Math.PI) / ROUND), w = Math.sin((k * 2 * Math.PI) / ROUND), over = dx * w - dz * u;
    const far = Math.abs(over) < 1e-9 ? Math.hypot(x0, z0) : (dx * z0 - dz * x0) / over, cell = row + (((k % ROUND) + ROUND) % ROUND);
    if (far > into[cell]) into[cell] = far;
  }
}
export function outline(pool: Pool, faces: Uint32Array, low: number, step: number, rows: number, into = new Float32Array(rows * ROUND)): Float32Array {
  const { at, arm } = pool, high = low + step * (rows - 1), x = [0, 0], z = [0, 0];
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i], b = faces[i + 1], c = faces[i + 2], ya = at[3 * a + 1] - HIP, yb = at[3 * b + 1] - HIP, yc = at[3 * c + 1] - HIP;
    const least = Math.min(ya, yb, yc), most = Math.max(ya, yb, yc);
    if (most < low || least > high || arm[a] > 0.4) continue;
    for (let j = Math.max(0, Math.ceil((least - low) / step)); j < rows && low + j * step <= most; j++) {
      const y = low + j * step;
      let n = 0;
      for (const [p, q, yp, yq] of [[a, b, ya, yb], [b, c, yb, yc], [c, a, yc, ya]]) {
        if (n > 1 || yp > y === yq > y) continue;
        const t = (y - yp) / (yq - yp);
        x[n] = at[3 * p] + (at[3 * q] - at[3 * p]) * t;
        z[n++] = at[3 * p + 2] + (at[3 * q + 2] - at[3 * p + 2]) * t;
      }
      if (n < 2) continue;
      reachAlong(x[0], z[0], x[1], z[1], into, j * ROUND);
    }
  }
  return into;
}

/** The cut edge turned in towards the skin, `deep` metres: cloth has a thickness, and there's no seeing up it. */
export function turnedIn(pool: Pool, edge: number[], deep: number): Uint32Array {
  const faces: number[] = [], pair = new Map<number, [number, number]>();
  const out = new Map<number, T.Vector3>(), a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  for (let i = 0; i < edge.length; i += 2) {
    a.fromArray(pool.at, 3 * edge[i]); b.fromArray(pool.at, 3 * edge[i + 1]); c.fromArray(pool.normal, 3 * edge[i]);
    const way = b.clone().sub(a).cross(c); // (away from the cloth, along it)
    for (const k of [edge[i], edge[i + 1]]) out.set(k, (out.get(k) ?? new T.Vector3()).add(way));
  }
  for (const [k, way] of out) {
    way.normalize();
    a.fromArray(pool.at, 3 * k);
    b.fromArray(pool.normal, 3 * k);
    pair.set(k, [pool.add(a.x, a.y, a.z, way.x, way.y, way.z, k), pool.add(a.x - b.x * deep, a.y - b.y * deep, a.z - b.z * deep, way.x, way.y, way.z, k)]);
  }
  for (let i = 0; i < edge.length; i += 2) {
    const [p, p1] = pair.get(edge[i])!, [q, q1] = pair.get(edge[i + 1])!;
    faces.push(q, p, p1, q, p1, q1);
  }
  return Uint32Array.from(faces);
}

/** The lines on `faces` where `field` is nought, each as its points in order, `out` metres off the cloth. */
export function isoline(pool: Pool, faces: Uint32Array, field: Field, out = 0, box: Box = {}): T.Vector3[][] {
  const v = values(pool, faces, field, box), points = new Map<number, T.Vector3>(), next = new Map<number, number>(), ends = new Set<number>();
  const meet = (a: number, b: number) => {
    const lo = Math.min(a, b), hi = Math.max(a, b), key = lo * 4194304 + hi;
    if (!points.has(key)) {
      const t = v[lo] / (v[lo] - v[hi]), p = new T.Vector3();
      for (let i = 0; i < 3; i++) p.setComponent(i, T.MathUtils.lerp(pool.at[3 * lo + i] + out * pool.normal[3 * lo + i], pool.at[3 * hi + i] + out * pool.normal[3 * hi + i], t));
      points.set(key, p);
    }
    return key;
  };
  for (let i = 0; i < faces.length; i += 3) {
    const ups = (v[faces[i]] > 0 ? 1 : 0) + (v[faces[i + 1]] > 0 ? 1 : 0) + (v[faces[i + 2]] > 0 ? 1 : 0);
    if (!ups || ups === 3) continue;
    const t = [faces[i], faces[i + 1], faces[i + 2]], one = t.findIndex((k) => v[k] > 0 === (ups === 1)), p = meet(t[one], t[(one + 1) % 3]), q = meet(t[one], t[(one + 2) % 3]);
    const [from, to] = ups === 1 ? [p, q] : [q, p];
    next.set(from, to);
    ends.add(to);
  }
  const lines: T.Vector3[][] = [];
  const walk = (from: number) => {
    const line: T.Vector3[] = [];
    let k: number | undefined = from;
    while (k !== undefined) { line.push(points.get(k)!); const n = next.get(k); next.delete(k); k = n; }
    if (line.length > 2) lines.push(line);
  };
  for (const from of [...next.keys()]) if (!ends.has(from)) walk(from);
  while (next.size) walk(next.keys().next().value!);
  // (a ring's last point is its first again)
  for (const l of lines) if (l[0] === l[l.length - 1]) l.pop();
  return lines.sort((a, b) => b.length - a.length);
}

// ---------------------------------------------------------------- bending it

/** Half a joint's turn, the way it goes: up in front as far as over the head, and back a little behind. */
const halfway = (turn: number) => {
  const a = T.MathUtils.euclideanModulo(turn + Math.PI / 3, 2 * Math.PI) - Math.PI / 3;
  return a <= Math.PI ? a / 2 : T.MathUtils.mapLinear(a, Math.PI, (5 * Math.PI) / 3, Math.PI / 2, -Math.PI / 6);
};

/** Each bone's matrix as the figure is posed (16 numbers a bone, in the figure's own space), and the halfway ones'. */
export function boneMatrices(group: T.Object3D, into = new Float32Array(16 * COUNT)): Float32Array {
  const joints = group.userData.joints as T.Object3D[], rest = group.userData.rest as T.Vector3[];
  const at = joints.map(() => new T.Matrix4()), turn = joints.map(() => new T.Euler());
  const above = [-1, -1, -1, 2, -1, 4, 5, -1, 7, -1, 9, 10], back = new T.Matrix4(), here = new T.Vector3(), there = new T.Vector3();
  joints.forEach((joint, k) => {
    joint.updateMatrix();
    at[k].copy(joint.matrix);
    if (above[k] >= 0) at[k].premultiply(at[above[k]]);
    turn[k].copy(joint.rotation);
  });
  joints.forEach((_, k) => at[k].multiply(back.makeTranslation(-rest[k].x, -rest[k].y, -rest[k].z)).toArray(into, 16 * k));
  HINGES.forEach(([a, b], h) => {
    // (an elbow or knee is turned from its own upper half; a shoulder or hip from the body, which has its own turn)
    const inner = above[b] === a, base = turn[a], joint = turn[b];
    const e = inner ? new T.Euler(halfway(joint.x), joint.y / 2, joint.z / 2) : new T.Euler(base.x + halfway(joint.x - base.x), (base.y + joint.y) / 2, (base.z + joint.z) / 2);
    const m = new T.Matrix4().makeRotationFromEuler(e);
    if (inner) m.premultiply(new T.Matrix4().extractRotation(at[a]));
    // about the joint itself, where the two halves put it
    here.copy(rest[b]).applyMatrix4(at[a]).add(there.copy(rest[b]).applyMatrix4(at[b])).multiplyScalar(0.5);
    there.copy(rest[b]).applyMatrix4(m);
    m.setPosition(here.sub(there)).toArray(into, 16 * (BONES.length + h));
  });
  const lift = group.userData.chestLift ?? 0;
  at[0].multiply(back.makeTranslation(0, lift, -0.15 * lift)).toArray(into, CHEST * 16);
  return into;
}

/** Points moved by their bones (what the graphics card does on the web and ports/core/src/body.cpp natively). */
export function dressed(p: ArrayLike<number>, bone: ArrayLike<number>, share: ArrayLike<number>, bones: Float32Array): Float32Array {
  const out = new Float32Array(p.length);
  for (let i = 0; i < p.length / 3; i++) for (let k = 0; k < 4; k++) {
    const w = share[4 * i + k], m = 16 * bone[4 * i + k];
    if (!w) continue;
    for (let a = 0; a < 3; a++) out[3 * i + a] += w * (bones[m + a] * p[3 * i] + bones[m + 4 + a] * p[3 * i + 1] + bones[m + 8 + a] * p[3 * i + 2] + bones[m + 12 + a]);
  }
  return out;
}
