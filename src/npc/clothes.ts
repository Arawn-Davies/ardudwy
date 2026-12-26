import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { fabric, tones, weatherLayer, type Appearance } from "./appearance";
import { BONES, HIP, ROUND, bare, bodyForm, cloth, cut, handsApart, isoline, outline, reachAlong, reachOf, rim, stripes, turnedIn, type Box, type Field, type Form, type Part, type Pool } from "./body";
import type { Outline, SkirtCut } from "./skirt";

/**
 * Everything the player wears, cut from their own body (body.ts): a garment is the body's surface held off the skin and
 * cut along its hem, neckline and cuffs, so it bends where they do and never comes apart from them. Heights here are
 * above the hips; the front is -Z.
 */
type G = T.BufferGeometry;
type Kind = "skin" | "cloth" | "woven";
type Ring = [y: number, width: number, depth: number, z?: number];
export type Worn = {
  form: Form;
  /** The body and what's cut from it, by what it's made of: bent by the bones. */
  sheets: Partial<Record<Kind, G>>;
  leftShoe: G;
  rightShoe: G;
  /** Skirts, and a coat's below the waist: they hang (skirt.ts). */
  hanging: { cut: SkirtCut; colour: number; woven: boolean; weave: number }[];
};

const { smoothstep, lerp, clamp } = T.MathUtils;
export const oval = (x: number, y: number, z: number, w: number, h: number, d: number, n = 14) =>
  new T.SphereGeometry(1, n, Math.max(4, n / 2)).scale(w, h, d).translate(x, y, z);
export const box = (x: number, y: number, z: number, w: number, h: number, d: number) => new T.BoxGeometry(w, h, d).translate(x, y, z);
export const cord = (r: number, ...path: [number, number, number][]) =>
  new T.TubeGeometry(new T.CatmullRomCurve3(path.map((v) => new T.Vector3(...v))), path.length === 2 ? 1 : path.length * 4, r, 8);

/** Horizontal sections, from the lowest up. */
export function loft(rows: Ring[], n = 28): G {
  const xyz: number[] = [], indices: number[] = [];
  rows.forEach(([y, w, d, z = 0], j) => {
    for (let i = 0; i < n; i++) {
      const a = (i * Math.PI * 2) / n;
      xyz.push(Math.sin(a) * w, y, z - Math.cos(a) * d);
      if (j) {
        const l = j * n + i, r = j * n + ((i + 1) % n);
        indices.push(l - n, l, r, l - n, r, r - n);
      }
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function tint(g: G, hex: number, variation = 0) {
  const p = g.getAttribute("position"), c = new T.Color(hex), rgb = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const shade = 1 + variation * Math.sin(p.getX(i) * 62 + p.getY(i) * 85 + p.getZ(i) * 54);
    rgb.set([c.r * shade, c.g * shade, c.b * shade], i * 3);
  }
  g.setAttribute("color", new T.BufferAttribute(rgb, 3));
  g.deleteAttribute("uv");
  return g;
}

const every = (...fields: Field[]): Field => (x, y, z, a, r) => { let v = Infinity; for (const f of fields) v = Math.min(v, f(x, y, z, a, r)); return v; };
const not = (f: Field): Field => (x, y, z, a, r) => -f(x, y, z, a, r);
/** The one or the other, their corners rounded. */
const either = (f: Field, g: Field, soft = 0.02): Field => (x, y, z, a, r) => {
  const p = f(x, y, z, a, r), q = g(x, y, z, a, r), h = Math.max(0, soft - Math.abs(p - q)) / soft;
  return Math.max(p, q) + (h * h * soft) / 4;
};

/** Garments as they're made up: pieces of cloth in their colours, sewn into one mesh of each kind. */
// Split long edges over the curved front panels only. Adjacent triangles
// share midpoints, including their interpolated bone weights.
function refineFront(pool: Pool, faces: Uint32Array) {
  const split = new Map<number, number>(), result: number[] = [];
  const stride = pool.count;
  function midpoint(i: number, j: number) {
    const a = 3*i, b = 3*j, { at, normal } = pool;
    if (at[a+2] > -0.075 || at[b+2] > -0.075 || at[a+1] < 1.14 || at[a+1] > 1.46 ||
        at[b+1] < 1.14 || at[b+1] > 1.46 || pool.arm[i] > 0.1 || pool.arm[j] > 0.1) return -1;
    const dx = at[b]-at[a], dy = at[b+1]-at[a+1], dz = at[b+2]-at[a+2];
    if (dx*dx + dy*dy + dz*dz < 0.018**2) return -1;
    const key = Math.min(i,j)*stride + Math.max(i,j);
    const cached = split.get(key);
    if (cached !== undefined) return cached;
    const curve = dx*(normal[b]-normal[a]) + dy*(normal[b+1]-normal[a+1]) + dz*(normal[b+2]-normal[a+2]);
    const k = pool.between(i,j,0.5);
    for (let d=0;d<3;d++) pool.at[3*k+d] += pool.normal[3*k+d]*clamp(curve/8,-0.001,0.001);
    split.set(key,k);
    return k;
  }
  for (let i=0;i<faces.length;i+=3) {
    const a=faces[i], b=faces[i+1], c=faces[i+2];
    const u=midpoint(a,b), v=midpoint(b,c), w=midpoint(c,a);
    if (u>=0 && v>=0 && w>=0) result.push(a,u,w, u,b,v, w,v,c, u,v,w);
    else if (u>=0 && v>=0) result.push(a,u,c, u,b,v, u,v,c);
    else if (v>=0 && w>=0) result.push(b,v,a, v,c,w, v,w,a);
    else if (w>=0 && u>=0) result.push(c,w,b, w,a,u, w,u,b);
    else if (u>=0) result.push(a,u,c, u,b,c);
    else if (v>=0) result.push(b,v,a, v,c,a);
    else if (w>=0) result.push(c,w,b, w,a,b);
    else result.push(a,b,c);
  }
  return split.size ? Uint32Array.from(result) : faces;
}

class Tailor {
  constructor(private readonly refine: boolean) {}
  private pieces: { kind: Kind; pool: Pool; faces: Uint32Array; colour: T.Color; weave: number }[] = [];
  put(kind: Kind, pool: Pool, faces: Uint32Array, hex: number, weave = 0) {
    if (faces.length) this.pieces.push({ kind, pool, faces, colour: new T.Color(hex), weave });
  }
  /** Something solid, made where it goes (its heights above the hips), that keeps with one bone. */
  pin(pool: Pool, g: G, hex: number, bone = 0, kind: Kind = "cloth") {
    const p = g.attributes.position.array, n = g.attributes.normal.array, count = p.length / 3, from = pool.count;
    for (let i = 0; i < p.length; i += 3) pool.add(p[i], p[i + 1] + HIP, p[i + 2], n[i], n[i + 1], n[i + 2], undefined, bone);
    const faces = new Uint32Array(g.index ? g.index.count : count);
    for (let i = 0; i < faces.length; i++) faces[i] = from + (g.index ? g.index.array[i] : i);
    this.put(kind, pool, faces, hex);
  }
  finish(kind: Kind): G | undefined {
    const pieces = this.pieces.filter((p) => p.kind === kind);
    if (this.refine) for (const piece of pieces) {
      if (piece.faces.length > 300) piece.faces = refineFront(piece.pool, piece.faces);
    }
    const corners = pieces.reduce((s, p) => s + p.faces.length, 0);
    if (!corners) return undefined;
    // each piece's own points, numbered as they're come to
    const index = new Uint32Array(corners), froms: Uint32Array[] = [];
    let points = 0, at = 0;
    for (const { pool, faces } of pieces) {
      const own = new Uint32Array(pool.count), list = new Uint32Array(Math.min(faces.length, pool.count)), first = points;
      for (let i = 0; i < faces.length; i++) {
        const k = faces[i];
        if (!own[k]) { list[points - first] = k; own[k] = ++points; }
        index[at++] = own[k] - 1;
      }
      froms.push(list.subarray(0, points - first));
    }
    const p = new Float32Array(3 * points), n = new Float32Array(3 * points), rgb = new Float32Array(3 * points), bone = new Uint16Array(4 * points), share = new Float32Array(4 * points);
    let i = 0;
    pieces.forEach(({ pool, colour: { r, g, b }, weave }, j) => {
      const { at, normal } = pool;
      for (const k of froms[j]) {
        const x = at[3 * k], y = at[3 * k + 1], z = at[3 * k + 2], shade = weave ? 1 + weave * Math.sin(x * 62 + y * 85 + z * 54) : 1, q = 3 * i, s = 4 * i++;
        p[q] = x; p[q + 1] = y; p[q + 2] = z;
        n[q] = normal[3 * k]; n[q + 1] = normal[3 * k + 1]; n[q + 2] = normal[3 * k + 2];
        rgb[q] = r * shade; rgb[q + 1] = g * shade; rgb[q + 2] = b * shade;
        for (let c = 0; c < 4; c++) { bone[s + c] = pool.bone[4 * k + c]; share[s + c] = pool.share[4 * k + c]; }
      }
    });
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(p, 3));
    g.setAttribute("normal", new T.BufferAttribute(n, 3));
    g.setAttribute("color", new T.BufferAttribute(rgb, 3));
    g.setAttribute("skinIndex", new T.BufferAttribute(bone, 4));
    g.setAttribute("skinWeight", new T.BufferAttribute(share, 4));
    g.setIndex(new T.BufferAttribute(index, 1));
    return g;
  }
}

type Make = {
  part: Part;
  /** What of the sheet it is: inside this line, or each of these in turn. */
  cover: Field | Field[];
  ease: Field;
  loose?: number;
  crease?: Field;
  kind: Kind;
  colour: number;
  weave?: number;
  /** How deep its cut edges are turned in. */
  hem?: number;
  /** Below this it keeps with the body, not the legs: what's under it hangs from there. */
  steady?: number;
  /** Below this its legs hang straight. */
  fall?: number;
};
/** One garment being made: a sheet over a part of the body, cut to what it covers, then painted, and patches sewn on. */
class Garment {
  pool: Pool;
  faces: Uint32Array;
  /** All of the sheet, before it was cut. */
  readonly whole: Uint32Array;
  private kind: Kind;
  private colour: number;
  private weave: number;
  constructor(private tailor: Tailor, form: Form, { part, cover, ease, loose = 0, crease, kind, colour, weave = 0.036, hem = 0.008, steady, fall }: Make) {
    this.kind = kind;
    this.colour = colour;
    this.weave = weave;
    const sheet = cloth(form, part, ease, loose, crease, fall), { bone, share, at, count } = (this.pool = sheet.pool);
    // (trousers hang from the shin, whatever the foot's doing)
    if (part === "lower") for (let i = 0; i < 4 * count; i++) if (bone[i] === FOOT_R || bone[i] === FOOT_L) bone[i]--;
    if (steady !== undefined) for (let i = 0; i < count; i++) {
      const y = at[3 * i + 1] - HIP;
      if (y > steady + 0.07 || sheet.pool.arm[i] > 0.4) continue;
      const stay = 1 - smoothstep(y, steady + 0.01, steady + 0.07);
      let own = 4 * i + 3;
      for (let k = 4 * i; k < 4 * i + 4; k++) { share[k] *= 1 - stay; if (!bone[k]) own = k; }
      if (bone[own]) { bone[own] = 0; share[own] = 0; }
      let rest = 0;
      for (let k = 4 * i; k < 4 * i + 4; k++) if (k !== own) rest += share[k];
      share[own] = 1 - rest;
    }
    this.whole = sheet.faces;
    let edge: number[] = [];
    this.faces = sheet.faces;
    for (const field of [cover].flat()) ({ inside: this.faces, edge } = cut(this.pool, this.faces, field));
    if (Array.isArray(cover)) edge = rim(this.faces);
    if (hem) this.tailor.put(kind, this.pool, turnedIn(this.pool, edge, hem), colour);
  }
  /** The cloth inside every one of some lines, cut out along each in turn (so a narrow band or a pocket has clean edges), and the rest. */
  private inside(fields: Field | Field[], box?: Box) {
    let inside = this.faces;
    const rest: Uint32Array[] = [];
    for (const field of [fields].flat()) {
      const part = cut(this.pool, inside, field, box);
      rest.push(part.outside);
      inside = part.inside;
    }
    return { inside, outside: joinedUp(rest) };
  }
  /** What's inside `fields` in another colour. */
  paint(fields: Field | Field[], hex: number, box?: Box) {
    const { inside, outside } = this.inside(fields, box);
    this.tailor.put(this.kind, this.pool, inside, hex, this.weave);
    this.faces = outside;
  }
  /** Stripes of another colour, `half` as wide each side of every whole number of `phase`. */
  stripe(phase: Field, half: number, hex: number) {
    const { inside, outside } = stripes(this.pool, this.faces, phase, half);
    this.tailor.put(this.kind, this.pool, inside, hex, this.weave);
    this.faces = outside;
  }
  /** Upright stripes: `round` from the front to the back of the body, and `about` from the outside to the inside of each arm. */
  checks(round: number, about: number, half: number, hex: number, middle: (down: number) => number[], back: number) {
    const { inside: arms, outside: trunk } = cut(this.pool, this.faces, (_x, _y, _z, arm) => arm - 0.5);
    const body = stripes(this.pool, trunk, (x, _y, z) => (Math.abs(Math.atan2(x, back - z)) / Math.PI) * round + 0.5, half);
    const sleeves = stripes(this.pool, arms, (x, _y, z, _arm, down) => { const [mx, mz] = middle(down); return (Math.abs(Math.atan2(z - mz, Math.abs(x) - mx)) / Math.PI) * about; }, half);
    this.tailor.put(this.kind, this.pool, joinedUp([body.inside, sleeves.inside]), hex, this.weave);
    this.faces = joinedUp([body.outside, sleeves.outside]);
  }
  /** What's inside `field` gone (hidden, or an opening): its edge turned in if it shows. */
  open(field: Field, hem = 0, box?: Box) {
    const { outside, edge } = cut(this.pool, this.faces, field, box);
    this.faces = outside;
    for (let i = 0; i < edge.length; i += 2) [edge[i], edge[i + 1]] = [edge[i + 1], edge[i]];
    if (hem) this.tailor.put(this.kind, this.pool, turnedIn(this.pool, edge, hem), this.colour);
  }
  /** Another thickness of cloth sewn on over what's inside `fields`, standing `out` off it. */
  patch(fields: Field | Field[], out: number, hex = this.colour, box?: Box) {
    const { inside, outside } = this.inside(fields, box), copy = new Map<number, number>(), p = this.pool;
    this.faces = joinedUp([inside, outside]);
    const lifted = (k: number) => {
      let c = copy.get(k);
      if (c === undefined) {
        const nx = p.normal[3 * k], ny = p.normal[3 * k + 1], nz = p.normal[3 * k + 2];
        copy.set(k, (c = p.add(p.at[3 * k] + out * nx, p.at[3 * k + 1] + out * ny, p.at[3 * k + 2] + out * nz, nx, ny, nz, k)));
      }
      return c;
    };
    const over = inside.map(lifted);
    this.tailor.put(this.kind, p, over, hex, this.weave);
    this.tailor.put(this.kind, p, turnedIn(p, rim(over), out + 0.001), hex);
  }
  /** Straps, each side, over the shoulder at `x` from the middle: from where `bodice` ends in front to where it does behind. */
  straps(x: number, half: number, bodice: Field) {
    const p = this.pool, { edge } = cut(p, this.whole, (u) => Math.abs(u) - x), way = new Map<number, T.Vector3>(), sides = new Map<number, number[]>();
    const kept: number[] = [];
    const v = (k: number, of: Float32Array) => new T.Vector3(of[3 * k], of[3 * k + 1], of[3 * k + 2]);
    for (let i = 0; i < edge.length; i += 2) {
      const [a, b] = [edge[i], edge[i + 1]];
      if (![a, b].every((k) => p.arm[k] < 0.7 && p.at[3 * k + 1] - HIP > 0.25 && bodice(p.at[3 * k], p.at[3 * k + 1] - HIP, p.at[3 * k + 2], p.arm[k], p.reach[k]) < 0.01)) continue;
      kept.push(a, b);
      for (const k of [a, b]) way.set(k, (way.get(k) ?? new T.Vector3()).add(v(b, p.at)).sub(v(a, p.at)));
    }
    const put = (k: number) => {
      const had = sides.get(k);
      if (had) return had;
      const n = v(k, p.normal), side = way.get(k)!.clone().cross(n).normalize(), at = v(k, p.at), made: number[] = [];
      // (across it: in under one edge, over the top, and in under the other)
      for (const [over, up, lean] of [[-half, -0.003, -1], [-half, 0.0012, -1], [-half * 0.8, 0.0024, 0], [half * 0.8, 0.0024, 0], [half, 0.0012, 1], [half, -0.003, 1]]) {
        const q = at.clone().addScaledVector(side, over).addScaledVector(n, up), m = n.clone().multiplyScalar(1 - Math.abs(lean) * 0.4).addScaledVector(side, lean).normalize();
        made.push(p.add(q.x, q.y, q.z, m.x, m.y, m.z, k));
      }
      sides.set(k, made);
      return made;
    };
    const faces: number[] = [];
    for (let i = 0; i < kept.length; i += 2) {
      const a = put(kept[i]), b = put(kept[i + 1]);
      for (let j = 0; j < 5; j++) faces.push(a[j], a[j + 1], b[j], a[j + 1], b[j + 1], b[j]);
    }
    this.tailor.put(this.kind, p, Uint32Array.from(faces), this.colour);
  }
  private fronts?: Map<number, number[]>;
  /** Where the cloth is at a height, `x` from the middle, in front: `out` off it. */
  front(x: number, y: number, out = 0): T.Vector3 {
    const { at, normal, arm } = this.pool, row = (v: number) => Math.round(v / 0.03);
    if (!this.fronts) {
      this.fronts = new Map();
      for (let k = 0; k < arm.length; k++) if (normal[3 * k + 2] < -0.1 && arm[k] < 0.5) { const j = row(at[3 * k + 1] - HIP); if (!this.fronts.has(j)) this.fronts.set(j, []); this.fronts.get(j)!.push(k); }
    }
    let best = Infinity;
    const p = new T.Vector3(x, y, 0);
    for (const j of [row(y) - 1, row(y), row(y) + 1]) for (const k of this.fronts.get(j) ?? []) {
      const d = (at[3 * k] - x) ** 2 + (at[3 * k + 1] - HIP - y) ** 2;
      if (d < best) { best = d; p.set(x + normal[3 * k] * out, y + normal[3 * k + 1] * out, at[3 * k + 2] + normal[3 * k + 2] * out); }
    }
    return p;
  }
  /** A cord along the line where `field` is nought; down the front of it only, if asked. */
  line(field: Field, radius: number, hex: number, out = 0, front = false) {
    const { at, normal } = this.pool, faces = front ? this.faces.filter((_, i, all) => { const k = 3 * all[i - (i % 3)] + 2; return at[k] < 0.03 && normal[k] < 0; }) : this.faces;
    let lowest: T.Vector3 | undefined;
    for (const whole of isoline(this.pool, faces, field, out).slice(0, front ? 1 : 2)) {
      // (a point every 12 mm is enough for a curve)
      const line = [whole[0]];
      for (const v of whole) if (v.distanceTo(line[line.length - 1]) > 0.012) line.push(v);
      if (line.length < 3) continue;
      const closed = whole[0].distanceTo(whole[whole.length - 1]) < 0.02 && !front;
      if (closed && line[0].distanceTo(line[line.length - 1]) < 0.008) line.pop();
      for (const point of line) if (!lowest || point.y < lowest.y) lowest = point;
      this.pin(new T.TubeGeometry(new T.CatmullRomCurve3(line, closed), line.length * 2, radius, 6, closed).translate(0, -HIP, 0), hex);
    }
    return lowest;
  }
  pin(g: G, hex: number) { this.tailor.pin(this.pool, g, hex); }
  done() { this.tailor.put(this.kind, this.pool, this.faces, this.colour, this.weave); }
}
const joinedUp = (parts: Uint32Array[]) => { const all = new Uint32Array(parts.reduce((s, p) => s + p.length, 0)); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } return all; };
const FOOT_R = BONES.indexOf("rightFoot"), FOOT_L = BONES.indexOf("leftFoot");

// How each top is cut: its hem above the hips; its sleeves, as a share of the arm to the wrist (none: sleeveless); how far
// off the skin it is at the chest, how much further at its hem and cuffs; and how loosely it hangs.
type TopCut = { hem: number; cuff?: number; ease: number; flare?: number; wide?: number; loose: number; woven?: boolean };
const TEE: TopCut = { hem: -0.035, cuff: 0.4, ease: 0.008, flare: 0.008, wide: 0.012, loose: 6, woven: true };
const JACKET: TopCut = { hem: -0.045, cuff: 1, ease: 0.017, flare: 0.012, wide: 0.004, loose: 10, woven: true };
/** Where a dress or a coat stops being cut to the body, and hangs (skirt.ts). */
const JOIN = 0.04;
const TOPS: Partial<Record<string, TopCut>> = {
  "Ribbed crop": { hem: 0.235, ease: 0.0035, loose: 0 },
  "Bandeau": { hem: 0.315, ease: 0.004, loose: 0 },
  "Cropped sweatshirt": { hem: 0.146, cuff: 0.96, ease: 0.012, wide: 0.02, loose: 9 },
  "Surfer tee": { ...TEE, cuff: 0.52, hem: -0.064, wide: 0.019, loose: 9 },
  "Skater dress": { hem: JOIN, cuff: 0.19, ease: 0.005, loose: 1 },
  "Slip dress": { hem: JOIN, ease: 0.006, loose: 2 },
  "Bikini top": { hem: 0.341, ease: 0.0035, loose: 0 },
  "Baby tee": { hem: 0.165, cuff: 0.24, ease: 0.005, wide: 0.004, loose: 2 },
  "Boxy tee": { ...TEE, hem: -0.07, cuff: 0.5, ease: 0.012, flare: 0.024, wide: 0.016, loose: 12 },
  "Oversized tee": { ...TEE, hem: -0.06, cuff: 0.5, ease: 0.012, flare: 0.024, wide: 0.016, loose: 12 },
  "Vest": { hem: -0.03, ease: 0.0045, flare: 0.006, loose: 3, woven: true },
  "Mini dress": { hem: JOIN, ease: 0.0035, loose: 1 },
  "Evening dress": { hem: JOIN, ease: 0.004, loose: 2 },
  "Day dress": { hem: JOIN, cuff: 0.36, ease: 0.006, wide: 0.012, loose: 4, woven: true },
  "Sports jersey": { ...TEE, ease: 0.01, flare: 0.012, wide: 0.02, loose: 9 },
  "Short sleeve shirt": { ...TEE, cuff: 0.44, ease: 0.011, flare: 0.014, wide: 0.018, loose: 8 },
  "Shirt": { hem: -0.04, cuff: 0.985, ease: 0.01, flare: 0.01, wide: 0.008, loose: 8, woven: true },
  "Jumper": { hem: -0.035, cuff: 0.99, ease: 0.013, flare: 0.006, wide: 0.004, loose: 9, woven: true },
  "Hoodie": { hem: -0.045, cuff: 0.99, ease: 0.018, flare: 0.012, wide: 0.004, loose: 12, woven: true },
  "Oxford shirt": { hem: -0.04, cuff: 0.985, ease: 0.01, flare: 0.01, wide: 0.008, loose: 8, woven: true },
  "Flannel shirt": { hem: -0.045, cuff: 0.985, ease: 0.012, flare: 0.012, wide: 0.01, loose: 9, woven: true },
  "Long sleeve tee": { ...TEE, cuff: 0.985, wide: 0.003 },
  "Henley": { ...TEE, cuff: 0.985, wide: 0.003 },
  "Track jacket": { hem: -0.03, cuff: 0.99, ease: 0.013, flare: 0.006, wide: 0.004, loose: 9, woven: true },
  "Varsity jacket": { ...JACKET, hem: -0.03, ease: 0.019, flare: 0.018 },
  "Moto jacket": { ...JACKET, hem: 0.005, ease: 0.013, flare: 0.006, loose: 6, woven: false },
  "Leather jacket": { ...JACKET, hem: 0.0, ease: 0.016, loose: 7, woven: false },
  "Denim jacket": { ...JACKET, hem: 0.0, ease: 0.016, loose: 7 },
  "Field jacket": { ...JACKET, hem: -0.07 },
  "Blazer": { ...JACKET, hem: -0.07, ease: 0.014, flare: 0.012 },
  "Linen blazer": { ...JACKET, hem: -0.075, ease: 0.014, flare: 0.018 },
  "Raincoat": { ...JACKET, hem: JOIN, ease: 0.02, flare: 0.016, woven: false },
  "Wool coat": { ...JACKET, hem: JOIN, ease: 0.024, flare: 0.014, loose: 12 },
  "Puffer": { ...JACKET, ease: 0.026, flare: 0.006, loose: 6, woven: false },
};
/** How each pair of trousers is cut: its hem above the hips, how far off the leg at the thigh and at the hem, how loose. */
type LegCut = { hem: number; ease: number; wide: number; loose: number };
const LONG = -0.842;
const LEGS: Partial<Record<string, LegCut>> = {
  "Leggings": { hem: -0.815, ease: 0.0025, wide: 0, loose: 0 },
  "Skinny jeans": { hem: -0.82, ease: 0.005, wide: 0.004, loose: 2 },
  "Slim trousers": { hem: LONG, ease: 0.007, wide: 0.01, loose: 4 },
  "Chinos": { hem: LONG, ease: 0.01, wide: 0.018, loose: 7 },
  "Suit trousers": { hem: LONG, ease: 0.01, wide: 0.026, loose: 8 },
  "Linen trousers": { hem: LONG, ease: 0.014, wide: 0.032, loose: 10 },
  "Bootcut jeans": { hem: LONG, ease: 0.007, wide: 0.036, loose: 4 },
  "Baggy jeans": { hem: LONG, ease: 0.017, wide: 0.036, loose: 12 },
  "Wide trousers": { hem: LONG, ease: 0.017, wide: 0.046, loose: 12 },
  "Parachute cargos": { hem: LONG, ease: 0.02, wide: 0.034, loose: 14 },
  "Cargo trousers": { hem: LONG, ease: 0.014, wide: 0.026, loose: 10 },
  "Joggers": { hem: -0.8, ease: 0.013, wide: 0.02, loose: 10 },
  "Track pants": { hem: LONG, ease: 0.012, wide: 0.022, loose: 9 },
  "Cropped trousers": { hem: -0.7, ease: 0.01, wide: 0.016, loose: 7 },
  "Shorts": { hem: -0.4, ease: 0.012, wide: 0.016, loose: 8 },
  "Running shorts": { hem: -0.24, ease: 0.01, wide: 0.02, loose: 7 },
  "Board shorts": { hem: -0.405, ease: 0.014, wide: 0.033, loose: 10 },
  "Linen shorts": { hem: -0.235, ease: 0.015, wide: 0.029, loose: 7 },
  "Beach shorts": { hem: -0.3, ease: 0.012, wide: 0.022, loose: 8 },
  "Denim shorts": { hem: -0.2, ease: 0.006, wide: 0.008, loose: 3 },
  "Bike shorts": { hem: -0.27, ease: 0.0028, wide: 0, loose: 0 },
};
const JEANS: LegCut = { hem: LONG, ease: 0.008, wide: 0.017, loose: 6 };
const WAIST = 0.105;

/** How a skirt, or a coat below the waist, is cut (skirt.ts), over what's there. */
function skirtCut(form: Form, style: string, dress: boolean, covered: number, over: Over[]): SkirtCut {
  const mini = style === "Mini skirt", tennis = style === "Tennis skirt", pleats = tennis || style === "Pleated skirt";
  const fitted = mini || style === "Pencil skirt";
  const length = mini ? (dress ? 0.25 : 0.235) : tennis ? 0.25 : style === "Midi skirt" ? 0.56 : fitted ? 0.45 : 0.37;
  const cuts: Record<string, [number,number,number,number]> = {
    // length, flare, fold count and fold depth
    "Skater skirt": [0.274,0.105,10,0.021],
    "Box pleat skirt": [0.315,0.068,14,0.026],
    "Sarong skirt": [0.408,0.044,4,0.012],
    "Fluted skirt": [0.49,0.06,9,0.022],
    "Circle skirt": [0.35,0.143,12,0.025],
  };
  const cut = cuts[style];
  if (cut) return { ...hangs(form,0.011,cut[0],dress ? JOIN+0.008 : 0.1,over,dress),
    loose:cut[1], pleats:cut[2], fold:cut[3], covered, wrapped:style==="Sarong skirt" };
  return { ...hangs(form, fitted ? 0.0055 : pleats ? 0.014 : 0.01, length, dress ? JOIN + 0.008 : 0.1, over, dress), loose: fitted ? 0 : style === "Denim skirt" ? 0.03 : 0.075, covered,
    pleats: pleats ? 28 : style === "Denim skirt" || fitted ? 0 : 7, fold: pleats ? 0.016 : 0.013, wrapped: style === "Wrap skirt" };
}
/** Taut cloth goes straight from the stomach to the thighs in front: how far forward that is at a height. */
function inFront(form: Form) {
  const STOMACH = 0.09, THIGH = -0.22, from = -form.girth(STOMACH)[1], to = -form.girth(THIGH)[1];
  return (y: number) => Math.max(-form.girth(y)[1], y > THIGH ? lerp(from, to, clamp((STOMACH - y) / (STOMACH - THIGH), 0, 1)) : 0);
}
function hangs(form: Form, off: number, length: number, top: number, over: Over[], joined: boolean): SkirtCut {
  const seat = Math.max(...[0.04, 0.02, 0, -0.02, -0.04, -0.06].map((y) => form.girth(y)[2]));
  const front = inFront(form); // (and down from the seat behind)
  const back = (y: number) => Math.max(form.girth(y)[2], y > -0.3 ? lerp(seat, form.girth(-0.3)[2], smoothstep(-y, -0.02, 0.3)) : 0);
  const wide = Math.max(...[0.02, 0, -0.02, -0.04, -0.06, -0.08, -0.1, -0.12, -0.14].map((y) => form.girth(y)[0]));
  const side = (y: number) => Math.max(form.girth(y)[0], y < -0.1 ? lerp(wide, form.girth(-length)[0], smoothstep(-y, 0.1, Math.max(0.24, length))) : 0);
  // (a little easier lower down, where a swinging leg presses on it)
  const clear = (r: number) => off + 0.0055 * smoothstep(r, 0.06, 0.2);
  const thigh = (r: number): [number, number, number] => [side(-r) - 0.1 + clear(r), back(-r) + clear(r), front(-r) + clear(r)], square = (r: number) => form.full(-r);
  return { length, top, body: round(over, thigh(LEGS_FROM), square(LEGS_FROM), joined), square, thigh };
}
type Over = { pool: Pool; faces: Uint32Array; off: number };
const LOWEST = -0.08, STEP = 0.01, ROWS = 22, LEGS_FROM = 0.06;
/**
 * The way round what a skirt's sewn to (`joined`), or lies over: from its top it falls straight to where it goes round the
 * thighs, and goes straight across the body's hollows.
 */
function round(over: Over[], [tw, back, front]: [number, number, number], square: number, joined: boolean): Outline {
  const far = new Float32Array(ROWS * ROUND), legs = new Float32Array(ROUND), from = joined ? JOIN : 0.07;
  for (const { pool, faces, off } of over) {
    const own = outline(pool, faces, LOWEST, STEP, ROWS);
    for (let i = 0; i < far.length - ROUND; i++) if (!own[i] && own[i + ROUND]) own[i] = own[i + ROUND]; // (as far as the next height down from its hem)
    for (let i = 0; i < far.length; i++) if (own[i]) far[i] = Math.max(far[i], own[i] + off);
  }
  // (standing: round one thigh, and straight across to the other)
  const at = (i: number) => { const t = (i * 2 * Math.PI) / 80, full = 1 + square * Math.sin(2 * t) ** 2, u = Math.cos(t), w = Math.sin(t); return [u * full * tw + (i <= 20 || i >= 60 ? 0.1 : -0.1), w * full * (w < 0 ? front : back)]; };
  for (let i = 0; i < 80; i++) { const [x0, z0] = at(i), [x1, z1] = at(i + 1); reachAlong(x0, z0, x1, z1, legs); }
  const start = Math.round((from - LOWEST) / STEP), first = far.slice(start * ROUND, (start + 1) * ROUND);
  for (let j = 0; j < ROWS; j++) {
    const y = LOWEST + j * STEP, row = far.subarray(j * ROUND, (j + 1) * ROUND), down = clamp((from - y) / (from + LEGS_FROM), 0, 1);
    if (down > 0) for (let i = 0; i < ROUND; i++) row[i] = Math.max(row[i], lerp(first[i], legs[i], down));
    const was = row.slice(), much = joined ? smoothstep(down, 0.05, 0.6) : 1;
    if (much > 0) for (let i = 0; i < ROUND; i++) {
      // from any point of it to any other less than half way round, in a straight line past here
      for (let a = 1; a < ROUND / 3; a++) for (let b = 1; b < ROUND / 3 && a + b < ROUND / 2; b += 2) {
        const p = was[(i - a + ROUND) % ROUND], q = was[(i + b) % ROUND], line = (p * q * SINE[a + b]) / (p * SINE[a] + q * SINE[b]);
        if (line > row[i]) row[i] = line;
      }
      row[i] = lerp(was[i], row[i], much);
    }
  }
  return { low: LOWEST, step: STEP, rows: ROWS, far };
}
const SINE = Array.from({ length: ROUND }, (_, i) => Math.sin((i * 2 * Math.PI) / ROUND));

export function wear(base: Appearance, weather: string): Worn {
  const layer = weatherLayer(base, weather);
  const a = { ...base, top: (layer === "None" ? base.top : layer) as string };
  const female = a.sex === "Female", skin = tones[a.skin], accent = fabric[a.accent];
  const coat = fabric[a.topColour], trousers = fabric[a.legColour], form = bodyForm(a.sex, a.build), tailor = new Tailor(a.sex === "Female");
  const darker = (hex: number, by: number) => new T.Color(hex).multiplyScalar(by).getHex();
  const pit = form.pit, arm = reachOf(form.at), skinPool = bare(form), hanging: Worn["hanging"] = [];
  // the base of the neck: from the notch in front up to the nape, and round its sides; how far above it a point is
  const NOTCH = female ? [0.557, -0.012] : [0.553, -0.004], LEAN = 0.45, MIDDLE = female ? 0.035 : 0.05;
  const above = (x: number, y: number, z: number) => y - NOTCH[0] - LEAN * (z - NOTCH[1]) - (female ? 4.4 : 3.6) * x * x;

  // ---- below the waist
  const skirt = a.legs.endsWith("skirt"), dress = a.top.endsWith("dress"), bikini = a.legs === "Bikini bottoms";
  const crop = a.top === "Bandeau" || a.top === "Cropped sweatshirt" || a.top === "Ribbed crop" || a.top === "Baby tee" || a.top === "Bikini top";
  const dark = 0x191820, exposed = skirt || bikini || a.legs.includes("shorts") || a.legs === "Shorts" || a.legs === "Cropped trousers";
  const stocking = a.hosiery === "Black tights" ? dark : a.hosiery === "Coloured tights" ? accent :
    a.hosiery === "Sheer tights" ? new T.Color(skin).lerp(new T.Color(dark), 0.72).getHex() : skin;
  const legs = LEGS[a.legs] ?? JEANS;
  const hidden: Field[] = []; // (what covers the skin, to leave out what's under it)

  // ---- above it
  const plan = TOPS[a.top] ?? TEE, coated = a.top === "Raincoat" || a.top === "Wool coat", coatLength = a.top === "Wool coat" ? 0.3 : 0.17;
  const jacket = plan.ease >= 0.013 && !["Jumper", "Hoodie", "Track jacket"].includes(a.top);
  const cuff = plan.cuff === undefined ? undefined : plan.cuff * arm;
  // a top's tucked into a skirt; a jacket hangs over it
  const over = skirt && !dress && jacket, tucked = skirt && !dress && !over && !crop;
  const hem = tucked ? 0.055 : plan.hem;
  const collared = ["Polo", "Shirt", "Short sleeve shirt", "Flannel shirt", "Oxford shirt", "Blazer"].includes(a.top) || a.top.endsWith("shirt") && a.top !== "T-shirt";
  const agape: ((y: number) => number) | undefined = // (how far each side of the middle it's open)
    a.top === "Linen blazer" ? (y) => 0.022 + 0.05 * smoothstep(y, 0.2, 0.54) + 0.045 * (1 - smoothstep(y, -0.08, 0.15))
    : a.top === "Moto jacket" ? (y) => 0.03 + 0.045 * smoothstep(y, 0.3, 0.54)
    : a.top === "Blazer" ? (y) => 0.066 * smoothstep(y, 0.2, 0.54) - 0.004
    : undefined;
  const opening: Field | undefined = agape && ((x, y, z, r) => (z > MIDDLE || r > 0.5 ? -1 : agape(y) - Math.abs(x)));

  let cover: Field, straps: [number, number, Field] | undefined, lift = 0; // (how far up the neck it comes)
  const waistDown: Field = (_x, y) => y - hem;
  const armhole: Field = (_x, _y, _z, r) => (0.4 - r) * 0.16;
  if (cuff !== undefined) {
    // set-in sleeves: the neck, the hem and the cuffs
    lift = a.top === "Jumper" || a.top === "Hoodie" || a.top === "Track jacket" ? 0.03 : collared ? 0.006 : jacket ? 0.012 : -0.006;
    const neck: Field = a.top === "V-neck tee"
      ? (x, y, z) => Math.min(lift - above(x, y, z), z < MIDDLE ? (0.445 + Math.abs(x) * 2.1 - y) * 0.43 : 1)
      : (x, y, z) => lift - above(x, y, z);
    cover = (x, y, z, r, down) => (r < 0.5 ? Math.min(y - hem, neck(x, y, z, r, down)) : cuff - down);
  } else {
    // sleeveless: a line round under the arms, and what goes up over the shoulders
    const swim = a.top === "Bikini top", mini = a.top === "Mini dress", vest = a.top === "Vest";
    const [front, under, behind] = swim ? [pit + 0.02, pit - 0.045, pit - 0.05] : mini ? [pit + 0.036, pit - 0.014, pit - 0.012]
      : vest ? [pit + 0.045, pit - 0.02, pit + 0.07] : a.top === "Evening dress" ? [pit + 0.03, pit - 0.016, pit] : [pit + 0.02, pit - 0.02, pit - 0.04];
    const bodice: Field = (x, y, z) => { const c = MIDDLE - z, up = Math.abs(c / Math.hypot(x, c)) ** 1.5; return under + ((c > 0 ? front : behind) - under) * up - y; };
    let shoulder: Field | undefined;
    if (a.top === "Bandeau") shoulder = undefined;
    else if (swim || a.top === "Slip dress" || mini || a.top === "Evening dress") straps = [swim ? 0.084 : 0.09, swim ? 0.003 : mini ? 0.0055 : 0.011, bodice];
    else if (a.top === "Ribbed crop") {
      // Carry the V-neck up across both shoulders without a separate collar.
      straps = [0.091, 0.013, bodice];
    } else shoulder = (x, y, z) => Math.min(0.026 - Math.abs(Math.abs(x) - 0.088), -0.014 - above(x, y, z));
    cover = every(waistDown, armhole, shoulder ? either(bodice, shoulder, vest ? 0.05 : 0.014) : bodice);
    if (swim) {
      // Scoop between the straps and keep a continuous underband.
      cover = every(cover, (x,y,z) => Math.max(z+0.025,
        Math.max(hem+0.018,pit-0.052+0.084*smoothstep(Math.abs(x),0,0.073))-y));
    }
    if (female && (mini || a.top === "Evening dress" || a.top === "Ribbed crop")) {
      const neckline: Field = (x, y, z) => Math.max(z + 0.025, Math.abs(x) - 0.077,
        pit - 0.018 + 0.095 * smoothstep(Math.abs(x), 0, 0.083) - y);
      cover = every(cover, neckline);
    }
  }
  const taper = (x: number, y: number, z: number) => (cuff === undefined ? 1 : lerp(0.4, 1, smoothstep(-above(x, y, z), -0.02, 0.07))); // (closer about the neck)
  const cuffWide = (down: number) => (plan.wide ?? 0) * (cuff ? smoothstep(down, 0.02, cuff) : 0);
  const joined = dress || coated, front = inFront(form);
  const ease: Field = (x, y, z, r, down) => {
    // (what hangs from it below starts from the same line)
    const straight = joined && y < 0.1 && z < 0 ? (front(y) + form.girth(y)[1]) * smoothstep(-z, 0.02, 0.07) * (1 - smoothstep(Math.abs(x), 0.09, 0.15)) : 0;
    const trunk = straight + plan.ease * taper(x, y, z) + (plan.flare ?? 0) * (1 - smoothstep(y, 0.02, 0.36)) * (tucked || dress ? 0.1 : 1);
    if (tucked && y < 0.14 && r < 0.5) return lerp(0.0015, trunk, smoothstep(y, 0.09, 0.14));
    return lerp(trunk, plan.ease * 0.85 + cuffWide(down), smoothstep(r, 0.3, 0.7));
  };
  const soft = plan.loose / 12;
  const crease: Field | undefined = plan.loose < 2 && !coated ? undefined : (x, y, z, r, down) => {
    if (a.top === "Puffer") return 0.013 * Math.abs(Math.sin(((r > 0.5 ? down : y + 0.045) * Math.PI) / 0.074)) ** 0.7;
    // folds: slanting from the arms, gathering above the hem, and across the inside of the elbow
    const trunk = 0.0032 * Math.sin(y * 46 + x * 21) * Math.sin(x * 26 + 0.6) + 0.0022 * Math.exp(-(((y - 0.13) / 0.09) ** 2)) * Math.cos(y * 96 + x * 34 + z * 19);
    const sleeve = 0.0026 * Math.sin(down * 74 + x * 30 + z * 22) * (0.4 + 0.6 * Math.exp(-(((down - 0.27) / 0.08) ** 2)));
    return soft * lerp(trunk * (1 - smoothstep(above(x, y, z), -0.1, -0.02)), sleeve, smoothstep(r, 0.3, 0.7));
  };
  const kind: Kind = plan.woven ? "woven" : "cloth";
  const top = new Garment(tailor, form, { part: "upper", cover: opening ? [cover, not(opening)] : cover, ease, loose: plan.loose, crease, kind, colour: coat, weave: plan.loose < 2 ? 0.012 : 0.036, hem: Math.min(0.012, plan.ease), steady: joined ? JOIN : undefined });
  if (straps) top.straps(...straps);
  hidden.push(opening ? every(cover, not(opening)) : cover);

  // ---- trousers, shorts and what's under a skirt
  const ribbed = a.legs === "Joggers";
  if (!skirt) {
    const low: Field = bikini
      ? (x, y) => Math.min(0.032 + 0.24 * Math.abs(x) - y, y - Math.min(0.014 + 0.24 * Math.abs(x), -0.088 + 1.08 * Math.max(0, Math.abs(x) - 0.024)))
      : (_x, y, z) => Math.min(WAIST - y, y - legs.hem - (legs.hem === LONG ? 0.03 * smoothstep(form.at.knee[2] - z, -0.01, 0.055) : 0)); // (up over the shoe)
    const legCover: Field = (x, y, z, r, down) => (r > 0.4 ? -1 : low(x, y, z, r, down));
    const overBoots = (a.shoes.endsWith("boots") || a.shoes === "Boots" || a.shoes === "High tops") && legs.hem < -0.6 && legs.wide > 0.006;
    const legEase: Field = (x, y, z) => {
      const wide = legs.wide * smoothstep(-y, 0.1, 0.62) * (ribbed ? 1 - smoothstep(-y, 0.68, 0.76) : 1), own = bikini ? 0.003 : legs.ease;
      const boots = overBoots ? 0.02 * smoothstep(-y, 0.5, 0.64) : 0;
      const out = lerp(Math.min(own, 0.005), own, smoothstep(-y, -0.1, 0.02)) + Math.max(wide, boots);
      // (not through the other leg, nor out over a top that hangs outside them)
      const room = y < -0.08 ? Math.max(0.0025, Math.abs(x) - 0.004) : bikini || crop ? 1 : Math.max(0.002, ease(x, y, z, 0, 0) - 0.005) + 0.5 * Math.max(0, hem - 0.01 - y);
      return Math.min(out, room);
    };
    const loose = bikini ? 0 : legs.loose;
    const folds: Field | undefined = loose < 3 ? undefined : (x, y, z) =>
      (loose / 14) * (0.0026 * Math.exp(-(((y + 0.45) / 0.07) ** 2)) * Math.sin(y * 105 + z * 30) + 0.0032 * smoothstep(-y, 0.6, 0.8) * Math.sin(y * 88 + z * 17 + x * 12)
        + 0.003 * Math.exp(-(((y + 0.07) / 0.06) ** 2)) * Math.sin(y * 90 + Math.abs(x) * 60));
    const pair = new Garment(tailor, form, { part: bikini ? "hips" : "lower", cover: legCover, ease: legEase, loose, crease: folds, kind: bikini || a.legs === "Leggings" || a.legs === "Bike shorts" ? "cloth" : "woven",
      colour: trousers, weave: 0.04, hem: Math.min(0.012, (bikini ? 0.003 : legs.ease) + 0.002), fall: legs.hem === LONG ? -0.72 : undefined });
    hidden.push(legCover);
    if (!crop && !(opening && a.top !== "Blazer")) pair.open((x, y, z, r, down) => cover(x, y, z, r, down) - 0.035, 0, { low: hem });
    const band = darker(trousers, 0.8);
    if (!bikini) pair.patch((_x, y) => y - WAIST + 0.031, 0.0018, a.legs === "Leggings" || a.legs === "Bike shorts" ? band : trousers, { low: 0.05 });
    const seam = (y: number) => lerp(-0.004, 0.03, smoothstep(-y, 0.1, 0.65)); // (the middle of the leg, from the side)
    const side: Field[] = [(x) => Math.abs(x) - 0.09, (_x, y, z) => z - seam(y) + 0.011, (_x, y, z) => seam(y) + 0.011 - z];
    if (a.legs === "Track pants" || a.legs === "Running shorts") pair.paint(side, accent);
    if (a.legs === "Beach shorts" || a.legs === "Board shorts") for (const at of [0.022, 0.054]) pair.paint([(_x, y) => y - legs.hem - at + 0.009, (_x, y) => legs.hem + at + 0.009 - y], accent, { high: legs.hem + 0.08 });
    if (a.legs === "Bike shorts") pair.paint((_x, y) => legs.hem + 0.022 - y, darker(trousers, 0.7), { high: legs.hem + 0.04 });
    if (a.legs === "Denim shorts") pair.patch((_x, y) => legs.hem + 0.032 - y, 0.002, darker(trousers, 1.4), { high: legs.hem + 0.06 });
    if (ribbed) pair.paint((_x, y) => legs.hem + 0.044 - y, darker(trousers, 0.8), { high: legs.hem + 0.08 });
    if (a.legs === "Cargo trousers" || a.legs === "Parachute cargos") {
      const pocket = (from: number, to: number, half: number): Field[] => [(x) => Math.abs(x) - 0.1, (_x, y) => y - from, (_x, y) => to - y, (_x, _y, z) => z - seam(-0.3) + half, (_x, _y, z) => seam(-0.3) + half - z];
      pair.patch(pocket(-0.375, -0.215, 0.066), 0.011, trousers, { low: -0.4, high: -0.19 });
      pair.patch(pocket(-0.245, -0.205, 0.07), 0.016, trousers, { low: -0.27, high: -0.18 });
    }
    pair.done();
  } else {
    // a short lining, so there's cloth under the skirt whichever way it's seen
    // (no higher than where the thighs start: they'd push it out through the skirt over the hips)
    const lining: Field = (_x, y, _z, r) => (r > 0.4 ? -1 : Math.min(-0.015 - y, y + 0.13));
    new Garment(tailor, form, { part: "hips", cover: lining, ease: () => 0.0015, kind: "cloth", colour: darker(dress ? coat : trousers, 0.45), weave: 0, hem: 0 }).done();
    hidden.push((_x, y, _z, r) => (r > 0.4 ? -1 : Math.min(0.09 - y, y + 0.13)));
    const fitted = a.legs === "Mini skirt" || a.legs === "Pencil skirt", skinned = { pool: skinPool, faces: form.index, off: fitted ? 0.0055 : 0.01 };
    const body = dress ? [{ pool: skinPool, faces: form.index, off: plan.ease }, { pool: top.pool, faces: top.faces, off: 0 }] : tucked ? [skinned, { pool: top.pool, faces: top.faces, off: 0.0025 }] : [skinned];
    hanging.push({ cut: skirtCut(form, a.legs, dress, coated ? coatLength : over ? -hem : 0, body), colour: dress ? coat : trousers, woven: a.legs === "Denim skirt" || a.top === "Day dress", weave: dress && plan.loose < 2 ? 0.012 : 0.036 });
  }
  if (coated) hanging.push({ cut: { ...hangs(form, plan.ease + (plan.flare ?? 0) + 0.004, coatLength, JOIN + 0.008, [{ pool: skinPool, faces: form.index, off: plan.ease + (plan.flare ?? 0) }, { pool: top.pool, faces: top.faces, off: 0 }], true), loose: 0.03, pleats: 0 }, colour: coat, woven: plan.woven === true, weave: 0.036 });

  // ---- what's under an open jacket
  if (opening && agape) {
    const shirt = a.top === "Blazer" ? 0xeae3cf : accent;
    const inner: Field = every((x, y, z, r) => (r > 0.3 || z > MIDDLE ? -1 : Math.min(0.15 - Math.abs(x), y + 0.02)), (x, y, z) => (a.top === "Blazer" ? 0.004 : -0.02) - above(x, y, z));
    const under = new Garment(tailor, form, { part: "upper", cover: inner, ease: (x, y, z) => 0.0055 * taper(x, y, z), kind: "cloth", colour: shirt, loose: 3, weave: 0.02, hem: 0.004 });
    under.done();
    hidden.push(inner);
    // the lapels, or a biker jacket's: folded back beside the opening
    const from = a.top === "Moto jacket" ? 0.33 : 0.2;
    const lapel = (low: number, high: number, wide: (y: number) => number) =>
      top.patch([(x, y) => Math.abs(x) - agape(y) + 0.001, (_x, _y, _z, r) => 0.3 - r, (_x, _y, z) => MIDDLE - z, (_x, y) => y - low, (_x, y) => high - y, (x, y, z) => 0.02 - above(x, y, z), (x, y) => agape(y) + wide(y) - Math.abs(x)],
        0.0045, darker(coat, a.top === "Moto jacket" ? 0.75 : 1.16), { low, high, back: MIDDLE });
    // (with a notch where it meets the collar)
    lapel(from, 0.455, (y) => 0.056 * smoothstep(y, from, 0.455));
    lapel(0.461, 0.7, (y) => 0.03 + 0.012 * smoothstep(y, 0.461, 0.475));
  }

  // ---- how each top's finished
  const striped = a.top === "Striped tee" || a.top === "Flannel shirt";
  const button = (y: number, r: number, hex: number, x = 0) => { const at = top.front(x, y, 0.002); top.pin(oval(x, y, at.z, r, r, 0.004, 10), hex); };
  // (down the outside of the arm: over its middle line, and no further from it than a stripe's half width)
  const { shoulder, elbow, wrist } = form.at, bent = Math.hypot(...elbow.map((v, i) => v - shoulder[i]));
  const along = (k: number, down: number) => (down < bent ? lerp(shoulder[k], elbow[k], down / bent) : lerp(elbow[k], wrist[k], (down - bent) / (arm - bent)));
  const outerArm: Field[] = [(_x, _y, _z, r) => r - 0.5, (x, _y, _z, _r, down) => Math.abs(x) - along(0, down), (_x, _y, z, _r, down) => z - along(2, down) + 0.01, (_x, _y, z, _r, down) => along(2, down) + 0.01 - z];
  if (striped) {
    if (a.top === "Flannel shirt") top.checks(8, 3, 0.07, darker(accent, 0.9), (down) => [along(0, down), along(2, down)], MIDDLE);
    top.stripe((_x, y) => (y - 0.033) / 0.068, a.top === "Flannel shirt" ? 0.09 : 0.14, accent);
  }
  if (a.top === "Track jacket" || a.top === "Sports jersey") top.paint(outerArm, accent);
  if (a.top === "Bikini top") top.paint((_x, y) => hem + 0.011 - y, accent, { high: hem + 0.04 });
  if (a.top === "Ribbed crop" || a.top === "Baby tee") top.patch([(_x, _y, _z, r) => 0.5 - r, (_x, y) => hem + 0.013 - y], 0.0012, coat, { high: hem + 0.04 });
  if (a.top === "V-neck tee") top.paint((x, y, z, r, down) => (r < 0.5 && y > 0.42 ? 0.011 - cover(x, y, z, r, down) : -1), accent, { low: 0.42 });
  const sleeved = cuff !== undefined;
  if (sleeved && !collared && !opening && a.top !== "V-neck tee" && !coated) {
    // the neckband
    const deep = a.top === "Hoodie" || a.top === "Jumper" ? 0.02 : 0.013;
    top.patch([(_x, _y, _z, r) => 0.5 - r, (x, y, z) => above(x, y, z) - lift + deep], 0.002, darker(coat, 0.93), { low: 0.4 });
  }
  if (a.top === "Varsity jacket") {
    const rib = darker(coat, 0.57);
    top.paint((_x, _y, _z, r, down) => Math.min((r - 0.5) * 0.16, arm - 0.05 - down), accent);
    top.paint((_x, _y, _z, r, down) => (r > 0.5 ? down - arm + 0.05 : -1), rib);
    top.paint((_x, y, _z, r) => (r > 0.5 ? -1 : hem + 0.05 - y), rib, { high: hem + 0.08 });
  }
  if (["Hoodie", "Jumper", "Track jacket"].includes(a.top)) {
    const rib = darker(coat, 0.88);
    top.paint((_x, _y, _z, r, down) => (r > 0.5 ? down - arm + 0.045 : -1), rib);
    if (!skirt) top.paint((_x, y, _z, r) => (r > 0.5 ? -1 : hem + 0.045 - y), rib, { high: hem + 0.08 });
  }
  if (a.top === "Moto jacket" || a.top === "Leather jacket") {
    const metal = 0xbeb9aa;
    top.patch([(_x, _y, _z, r) => 0.5 - r, (_x, y) => hem + 0.038 - y], 0.003, darker(coat, 0.8), { high: hem + 0.07 });
    if (a.top === "Moto jacket") {
      top.line((x, y, z) => (z > MIDDLE || !agape ? 1 : Math.abs(x) - agape(y) - 0.004), 0.0028, metal, 0.001);
      for (const side of [-1, 1]) button(0.445, 0.006, metal, side * 0.1);
    }
    for (const side of [-1, 1]) {
      const from = top.front(side * 0.1, 0.1, 0.002), to = top.front(side * 0.128, 0.19, 0.002);
      top.pin(cord(0.003, [from.x, from.y, from.z], [(from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2 - 0.002], [to.x, to.y, to.z]), metal);
    }
  }
  const chestPocket = (x0: number, x1: number, y0: number, y1: number): Field[] => [(_x, _y, z) => MIDDLE - z, (x) => Math.abs(x) - x0, (x) => x1 - Math.abs(x), (_x, y) => y - y0, (_x, y) => y1 - y];
  if (a.top === "Denim jacket" || a.top === "Field jacket" || a.top === "Wool coat" || a.top === "Raincoat" || a.top === "Linen blazer" || a.top === "Blazer") {
    top.patch(chestPocket(0.05, 0.125, -0.02, 0.09), 0.004, coat, { low: -0.05, high: 0.12, back: MIDDLE });
    top.patch(chestPocket(0.048, 0.127, 0.082, 0.106), 0.007, coat, { low: 0.05, high: 0.14, back: MIDDLE });
  }
  if (a.top === "Denim jacket" || a.top === "Field jacket") {
    top.patch(chestPocket(0.045, 0.118, 0.33, 0.42), 0.003, coat, { low: 0.30, high: 0.45, back: MIDDLE });
    top.patch(chestPocket(0.043, 0.12, 0.404, 0.43), 0.0055, coat, { low: 0.37, high: 0.46, back: MIDDLE });
  }
  if (a.top === "Hoodie") top.patch((x, y, z) => (z > 0 ? -1 : Math.min(0.125 - 0.5 * Math.max(0, y - 0.07) - Math.abs(x), y - 0.015, 0.15 - y)), 0.006, coat, { low: 0, high: 0.17, back: 0 });
  if (a.top === "Shirt" || a.top === "Oxford shirt" || a.top === "Flannel shirt") top.patch([(_x, _y, z) => MIDDLE - z, (x) => x + 0.013, (x) => 0.013 - x], 0.0016, coat, { back: MIDDLE });
  const chest = NOTCH[0] - 0.02;
  if (a.top === "Henley" || a.top === "Polo") {
    top.patch([(_x, _y, z) => MIDDLE - z, (x) => x + 0.014, (x) => 0.014 - x, (_x, y) => y - chest + 0.13], 0.0016, coat, { low: chest - 0.16, back: MIDDLE });
    for (const y of [chest - 0.1, chest - 0.06, chest - 0.02]) button(y, 0.006, 0xe5ded0);
  }
  if (a.top === "Blazer" || a.top === "Linen blazer") for (const y of a.top === "Blazer" ? [0.06, 0.16] : [0.17]) button(y, 0.0085, darker(coat, 0.5), 0.02);
  else if (a.top.endsWith("shirt") && a.top !== "T-shirt" || a.top === "Shirt" || a.top === "Denim jacket" || a.top === "Varsity jacket") for (let y = Math.max(0.0, hem + 0.05); y < chest; y += 0.088) button(y, a.top === "Varsity jacket" ? 0.0085 : 0.0055, a.top === "Varsity jacket" ? 0xbeb9aa : 0xd6cbb8);
  if (a.top === "Wool coat") for (const y of [0.05, 0.16, 0.27, 0.38]) for (const side of [-1, 1]) button(y, 0.013, 0x38291c, side * 0.05);
  if (["Puffer", "Raincoat", "Track jacket", "Field jacket", "Leather jacket"].includes(a.top)) top.line((x) => x, 0.0035, 0x292925, 0.002, true);

  // collars: a band that stands up round the neck and folds over
  const roundNeck = (height: Field, out: number, hex: number, thick: number, gap: Field | undefined, loose = 2) => {
    const field = gap ? every(height, not(gap)) : height;
    const band = new Garment(tailor, form, { part: "neck", cover: field, ease: () => out, kind, colour: hex, loose, weave: 0.02, hem: thick });
    band.done();
  };
  const split = (from: number): Field => (x, y, z) => (z > 0.02 ? -1 : 0.002 + 0.55 * Math.max(0, from - above(x, y, z)) - Math.abs(x));
  if (collared) {
    const hex = a.top === "Blazer" ? 0xeae3cf : coat;
    roundNeck((x, y, z, r) => (r > 0.4 || y < 0.4 ? -1 : 0.017 - Math.abs(above(x, y, z) - 0.02)), 0.0065, hex, 0.003, split(0.034));
    // (its leaves lie down over the shirt, to a point each side of the throat)
    roundNeck((x, y, z, r) => (r > 0.4 || y < 0.4 ? -1 : Math.min(0.036 - above(x, y, z), above(x, y, z) + 0.02 + 0.026 * Math.exp(-(((Math.abs(x) - 0.05) / 0.028) ** 2)) * (z < MIDDLE ? 1 : 0))), plan.ease + 0.0055, hex, 0.004, split(0.034));
  }
  if (a.top === "Wool coat" && a.accessory !== "Scarf") roundNeck((x, y, z, r) => (r > 0.4 || y < 0.4 ? -1 : 0.045 - Math.abs(above(x, y, z) + 0.008)), 0.034, 0xc7b69a, 0.014, split(0.04), 6);
  if (a.top === "Raincoat" || a.top === "Hoodie") {
    // the hood, down: a roll of cloth round the neck, full behind
    roundNeck((x, y, z, r) => (y < 0.35 ? -1 : Math.min((0.4 - r) * 0.16, 0.032 - above(x, y, z), 0.612 - y, above(x, y, z) + 0.062 + 0.07 * smoothstep(z, 0, 0.1))), 0.03, coat, 0.02, split(0.03), 8);
    // (wide at the nape, hanging to a rounded point, fullest low down)
    const drop = (y: number) => clamp((0.61 - y) / 0.23, 0, 1), within = (x: number, y: number) => 0.135 * Math.sqrt(1 - drop(y) ** 2.6) - Math.abs(x);
    new Garment(tailor, form, { part: "upper", cover: (x, y, z, r) => (r > 0.5 || z < 0.02 ? -1 : Math.min(within(x, y), y - 0.38)),
      ease: (x, y) => plan.ease + 0.004 + (0.02 + 0.04 * smoothstep(drop(y), 0.1, 0.7)) * Math.sqrt(clamp(within(x, y) / 0.07, 0, 1)), kind, colour: coat, loose: 5,
      crease: (x, y) => 0.0035 * Math.sin(y * 62 + 420 * x * x), weave: 0.036, hem: 0.02 }).done();
    for (const side of [-1, 1]) {
      const path = [0.5, 0.47, 0.43, 0.39, 0.36].map((y, i) => top.front(side * (0.046 - 0.001 * i), y, 0.0045));
      top.pin(cord(0.0033, ...path.map((v) => [v.x, v.y, v.z] as [number, number, number])), 0xccc3ac);
    }
  }
  if (a.top === "Field jacket" || a.top === "Leather jacket" || a.top === "Denim jacket" || a.top === "Moto jacket")
    roundNeck((x, y, z, r) => (r > 0.4 || y < 0.4 ? -1 : 0.025 - Math.abs(above(x, y, z) - 0.008)), plan.ease + 0.004, darker(coat, 0.9), 0.008, split(0.03));
  if (a.top === "Puffer" || a.top === "Track jacket") roundNeck((x, y, z, r) => (r > 0.4 || y < 0.4 ? -1 : 0.026 - Math.abs(above(x, y, z) - 0.012)), a.top === "Puffer" ? 0.022 : 0.01, coat, 0.008, split(0.036));
  if (a.top === "Day dress") top.patch([(_x, _y, _z, r) => 0.5 - r, (_x, y) => y - 0.188, (_x, y) => 0.212 - y], 0.0025, darker(coat, 0.67), { low: 0.16, high: 0.24 });

  // ---- accessories
  if (a.accessory === "Chain" && !jacket) {
    // (round the base of the neck and down to a point in front, on the skin or on the cloth over it)
    const bareNeck = !sleeved || a.top === "V-neck tee", low = bareNeck ? 0.49 : 0.46, gold = 0xe0b264;
    const on = new Garment(tailor, form, { part: "neck", cover: () => 1, ease: bareNeck ? () => 0.001 : ease, kind: "cloth", colour: gold, loose: bareNeck ? 0 : plan.loose, crease: bareNeck ? undefined : crease, hem: 0 });
    const link = on.line((x,y,z,r) => r > 0.5 ? -1 :
      lerp(above(x,y,z), y-low-0.85*Math.abs(x), smoothstep(-z,0.015,0.075)), 0.002, gold, 0.003);
    // Anchor the pendant to the actual chain after fitting and resampling it.
    if (link) {
      const y = link.y-HIP, x = link.x;
      const z = Math.min(link.z-0.002,on.front(x,y-0.023,0.006).z);
      on.pin(cord(0.0018,[x,y,link.z],[x,y-0.006,z],[x,y-0.012,z]),gold);
      on.pin(oval(x,y-0.016,z,0.0095,0.012,0.003,12),gold);
    }
  } else if (a.accessory === "Scarf") {
    roundNeck((x, y, z, r) => (y < 0.35 ? -1 : Math.min((0.4 - r) * 0.16, 0.048 - Math.abs(above(x, y, z) + 0.004))), plan.ease + 0.024, accent, 0.016, undefined, 8);
    top.patch([(_x, _y, z) => MIDDLE - z, (x) => x - 0.02, (x) => 0.092 - x, (_x, y) => y - 0.26], 0.016, accent, { low: 0.23, back: MIDDLE });
    top.patch([(_x, _y, z) => MIDDLE - z, (x) => x + 0.029, (x) => 0.041 - x, (_x, y) => y - 0.34], 0.011, accent, { low: 0.31, back: MIDDLE });
  } else if (a.accessory === "Backpack") {
    const back = form.girth(0.3)[2] + plan.ease;
    top.pin(oval(0, 0.33, back + 0.075, 0.16, 0.245, 0.1, 20), accent);
    top.pin(oval(0, 0.255, back + 0.15, 0.125, 0.13, 0.05, 16), darker(accent, 0.9));
    const strap = (x: number, y: number) => Math.abs(x) - 0.114 - 0.008 * (1 - smoothstep(y, 0.26, 0.4));
    top.patch([(_x, y, z) => (z < 0 ? y - 0.23 : y - 0.44), (x, y) => strap(x, y) + 0.02, (x, y) => 0.02 - strap(x, y)], 0.006, 0x25272a, { low: 0.17 });
  } else if (a.accessory === "Tie") {
    const knot = NOTCH[0] - 0.022, width = (y: number) => (y > knot - 0.028 ? 0.016 + 0.2 * (y - knot + 0.028) : lerp(0.031, 0.013, clamp((y - 0.13) / (knot - 0.158), 0, 1)));
    top.patch([(_x, _y, z) => MIDDLE - z, (x, y) => width(y) - x, (x, y) => width(y) + x, (_x, y) => knot + 0.008 - y, (x, y) => y - 0.1 - Math.abs(x) * 0.9], 0.007, accent, { low: 0.07, back: MIDDLE });
  }
  top.done();

  // ---- the skin that shows, and tights
  // (not under what's worn, by more than a little; the foot's in the shoe; and the neck stops where the painted head begins)
  const { hands, rest } = handsApart(), covered = hidden.length;
  let shown = cut(skinPool, rest, (x, y, z, r, down) => {
    let least = y + HIP - 0.045;
    for (let i = 0; i < covered && least > 0; i++) least = Math.min(least, 0.014 - hidden[i](x, y, z, r, down));
    return least;
  }).inside;
  if (exposed && stocking !== skin) {
    const leg = cut(skinPool, shown, (_x, y, _z, r) => (r > 0.4 ? -1 : 0.1 - y), { high: 0.12 });
    tailor.put("skin", skinPool, leg.inside, stocking);
    shown = leg.outside;
  }
  tailor.put("skin", skinPool, shown, skin);
  tailor.put("skin", skinPool, hands, skin);
  if (exposed && a.hosiery === "Knee socks") new Garment(tailor, form, { part: "lower", cover: (_x, y, _z, r) => (r > 0.4 ? -1 : Math.min(-0.49 - y, y + 0.84)), ease: () => 0.003, kind: "cloth", colour: accent, weave: 0.03, hem: 0.003 }).done();

  const shoe = footwear(a, female, stocking);
  return { form, hanging, leftShoe: shoe, rightShoe: shoe.clone(), sheets: { skin: tailor.finish("skin"), cloth: tailor.finish("cloth"), woven: tailor.finish("woven") } };
}

/** A shoe's shape, sole to top: outlines at each height, a foot's own (rounder at the toes, narrow at the heel). */
function last(rows: Ring[], n = 36): G {
  const g = loft(rows, n), p = g.attributes.position;
  rows.forEach(([, w, d, mid = 0], j) => {
    for (let i = 0; i < n; i++) {
      const k = j * n + i, u = d ? (p.getZ(k) - mid) / d : 0, x = w ? p.getX(k) / w : 0;
      // (fuller than an oval at the ball of the foot, narrower behind)
      p.setX(k, w * Math.sign(x) * Math.abs(x) ** 0.86 * (1 - 0.24 * smoothstep(u, -0.35, 0.75) * smoothstep(d, 0.06, 0.12)));
    }
  });
  g.computeVertexNormals();
  return g;
}
/** The foot, or what's close over it, up to a height, `out` off it. */
const FOOT: Ring[] = [[-0.436, 0.058, 0.136, -0.05], [-0.424, 0.063, 0.142, -0.05], [-0.41, 0.064, 0.142, -0.05], [-0.396, 0.062, 0.133, -0.043], [-0.383, 0.058, 0.117, -0.031],
  [-0.37, 0.052, 0.099, -0.018], [-0.357, 0.046, 0.08, -0.004], [-0.343, 0.042, 0.063, 0.004], [-0.325, 0.04, 0.052, 0.008], [-0.3, 0.041, 0.05, 0.008], [-0.25, 0.046, 0.054, 0.012], [-0.19, 0.056, 0.065, 0.018], [-0.118, 0.064, 0.074, 0.022]];
function upTo(top: number, out: number, wide = 1): Ring[] {
  const rows: Ring[] = [];
  for (let k = 0; k < FOOT.length && FOOT[k][0] < top - 0.002; k++) rows.push(FOOT[k]);
  const k = FOOT.findIndex((row) => row[0] >= top - 1e-6), hi = FOOT[k < 0 ? FOOT.length - 1 : k], lo = FOOT[Math.max(0, (k < 0 ? FOOT.length : k) - 1)], u = (top - lo[0]) / (hi[0] - lo[0] || 1);
  rows.push([top, lerp(lo[1], hi[1], u), lerp(lo[2], hi[2], u), lerp(lo[3] ?? 0, hi[3] ?? 0, u)]);
  const over = rows.map(([y, w, d, z]): Ring => [y, w * wide + out, d + out, z]), [y, w, d, z] = over[over.length - 1];
  return [...over, [y + 0.003, w - 0.003, d - 0.003, z], [y - 0.004, w - 0.009, d - 0.009, z], [y - 0.03, 0.01, 0.01, z]];
}
/** The foot itself, where a shoe's cut low: it runs on up inside the leg. */
const barefoot = (wide = 1) => upTo(-0.31, 0, wide).map(([y, w, d, z]): Ring => { const thin = lerp(1, 0.74, smoothstep(y, -0.4, -0.35)); return [y, w * thin, d * thin, z]; });
/** A flat sole, `thick`, a little proud of what stands on it. */
const sole = (thick: number, out: number, bottom = -0.45): G => {
  const w = 0.064 + out, d = 0.142 + out;
  return last([[bottom, 0, 0, -0.05], [bottom, w - 0.006, d - 0.006, -0.05], [bottom + 0.005, w, d, -0.05], [bottom + thick - 0.003, w + 0.001, d + 0.001, -0.05], [bottom + thick, w - 0.003, d - 0.003, -0.05], [bottom + thick, 0.01, 0.05, -0.05]]);
};

function footwear(a: { shoes: Appearance["shoes"]; shoeColour: Appearance["shoeColour"]; shoeTrim: Appearance["shoeTrim"]; accent: Appearance["accent"] }, female: boolean, stocking: number): G {
  const shoe = fabric[a.shoeColour], accent = fabric[a.accent], trim = a.shoeTrim === "Original" ? undefined : fabric[a.shoeTrim];
  const boots = a.shoes.endsWith("boots") || a.shoes === "Boots", casual = ["Court trainers", "Trainers", "High tops", "Running shoes", "Canvas shoes"].includes(a.shoes);
  const parts: G[] = [], add = (g: G, hex: number) => parts.push(tint(g, hex));
  const darker = (hex: number, by: number) => new T.Color(hex).multiplyScalar(by).getHex();
  /** Where the top of the shoe is, down the middle, at a distance along it. */
  const instep = (z: number, out: number) => { for (let k = 2; k < 9; k++) { const front = (FOOT[k][3] ?? 0) - FOOT[k][2] - out; if (front >= z) { const was = (FOOT[k - 1][3] ?? 0) - FOOT[k - 1][2] - out; return lerp(FOOT[k - 1][0], FOOT[k][0], clamp((z - was) / (front - was), 0, 1)); } } return FOOT[8][0]; };
  /** How far out its side is, at a height and a distance along it. */
  const flank = (y: number, z: number, out: number) => {
    const k = clamp(FOOT.findIndex((row) => row[0] >= y), 1, FOOT.length - 1), lo = FOOT[k - 1], hi = FOOT[k], u = (y - lo[0]) / (hi[0] - lo[0]);
    const w = lerp(lo[1], hi[1], u) + out, d = lerp(lo[2], hi[2], u) + out, c = clamp((z - lerp(lo[3] ?? 0, hi[3] ?? 0, u)) / d, -1, 1);
    return w * Math.sqrt(1 - c * c) ** 0.86 * (1 - 0.24 * smoothstep(c, -0.35, 0.75) * smoothstep(d, 0.06, 0.12));
  };
  const laces = (from: number, to: number, count: number, out: number, hex: number) => { for (let i = 0; i < count; i++) { const z = lerp(from, to, i / (count - 1)), y = instep(z, out) + 0.0025; add(cord(0.0026, [-0.02, y - 0.004, z + 0.004], [0, y + 0.0005, z], [0.02, y - 0.004, z + 0.004]), hex); } };
  if (a.shoes === "Heels" || a.shoes === "Court shoes") {
    // the foot tipped up on its heel, in a shoe cut low
    const RAISED = -0.36, tip = (g: G) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), up = smoothstep(z, -0.12, 0.05); p.setY(i, p.getY(i) + 0.052 * up * (1 - smoothstep(p.getY(i), -0.38, -0.33))); } g.computeVertexNormals(); return g; };
    add(tip(last(barefoot(0.92))), stocking);
    const upper = upTo(-0.402, 0.004, 0.92), low = last([...upper]);
    const p = low.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > -0.42) p.setY(i, p.getY(i) + 0.014 * smoothstep(p.getZ(i), 0.02, 0.08) - 0.006 * smoothstep(-p.getZ(i), 0.02, 0.1) * (1 - smoothstep(-p.getZ(i), 0.12, 0.17)));
    add(tip(low), shoe);
    add(tip(sole(0.009, 0, -0.446)), trim ?? darker(shoe, 0.6));
    const slim = a.shoes === "Heels" ? 0.0075 : 0.017;
    add(loft([[-0.45, 0, 0, 0.062], [-0.45, slim, slim, 0.062], [-0.425, slim * 1.05, slim * 1.1, 0.06], [-0.395, slim * 1.7 + 0.004, slim * 1.7 + 0.004, 0.054], [-0.384, 0.03, 0.03, 0.05], [RAISED - 0.02, 0.01, 0.01, 0.05]], 16), shoe);
  } else if (a.shoes === "Flats") {
    add(last(barefoot()), stocking);
    add(last(upTo(-0.398, 0.004)), shoe);
    add(sole(0.009, 0.005), trim ?? darker(shoe, 0.5));
  } else if (a.shoes === "Sandals") {
    add(last(barefoot()), stocking);
    add(sole(0.016, 0.006), trim ?? darker(shoe, 0.7));
    // (two straps over the foot, and one behind the heel)
    for (const [z, wide] of [[-0.125, 0.026], [-0.07, 0.02]] as const) {
      const over = last(upTo(-0.35, 0.004)), p = over.attributes.position, index = over.index!.array, kept: number[] = [];
      for (let i = 0; i < index.length; i += 3) if ([0, 1, 2].every((k) => Math.abs(p.getZ(index[i + k]) - z) < wide)) kept.push(index[i], index[i + 1], index[i + 2]);
      over.setIndex(kept);
      add(over, shoe);
    }
    add(cord(0.004, [-0.05, -0.385, 0.0], [-0.044, -0.374, 0.045], [0, -0.368, 0.078], [0.044, -0.374, 0.045], [0.05, -0.385, 0.0]), shoe);
  } else {
    const slim = ["Dress shoes", "Brogues", "Loafers", "Ankle boots", "Tall boots"].includes(a.shoes), thick = a.shoes === "Platform shoes" ? 0.05 : casual ? 0.028 : boots && !slim ? 0.03 : 0.016;
    const top = a.shoes === "Tall boots" ? -0.118 : a.shoes === "Ankle boots" ? -0.285 : a.shoes === "Boots" || a.shoes === "High tops" ? -0.262 : slim ? -0.348 : -0.335, out = slim ? 0.004 : 0.008;
    add(last(upTo(top, out, slim ? 0.94 : 1)), shoe);
    add(sole(thick, out + (casual ? 0.004 : 0.003)), trim ?? (casual ? 0xe4e1d8 : a.shoes === "Platform shoes" ? accent : 0x24221e));
    if (slim || boots) add(box(0, -0.443 + 0.004, 0.055, 0.075, 0.018, 0.06), trim ?? 0x1d1b18);
    if (casual || a.shoes === "Boots" || a.shoes === "Dress shoes" || a.shoes === "Brogues") laces(-0.115, -0.066, casual ? 5 : 4, out, trim ?? (casual ? 0xe8e6df : 0x3a3029));
    if (casual) {
      // a rolled collar, and a toe cap
      const [y, w, d, z] = upTo(top, out)[upTo(top, out).length - 4];
      add(new T.TorusGeometry(1, 0.13, 8, 28).rotateX(Math.PI / 2).scale(w - 0.003, 0.045, d - 0.003).translate(0, y, z ?? 0), darker(shoe, 0.92));
    }
    if (a.shoes === "Court trainers" || a.shoes === "Running shoes") for (const side of [-1, 1])
      add(cord(0.0032, ...[0, 0.25, 0.5, 0.75, 1].map((t): [number, number, number] => { const y = lerp(-0.412, -0.366, t ** 1.4), z = lerp(-0.1, 0.03, t); return [side * (flank(y, z, out) + 0.0002), y, z]; })), trim ?? accent);
    if (a.shoes === "Loafers") add(cord(0.006, [-0.045, -0.392, -0.075], [0, instep(-0.085, out) + 0.004, -0.085], [0.045, -0.392, -0.075]), trim ?? darker(shoe, 0.75));
    if (a.shoes === "Brogues") for (let i = -3; i <= 3; i++) add(oval(i * 0.012, instep(-0.15 + Math.abs(i) * 0.006, out) + 0.0005, -0.15 + Math.abs(i) * 0.006, 0.0035, 0.002, 0.0035, 8), trim ?? darker(shoe, 0.5));
  }
  return mergeGeometries(parts).scale(female ? 0.8 : 0.88, 1, female ? 0.86 : 0.95);
}
