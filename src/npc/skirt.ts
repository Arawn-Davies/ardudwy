import * as T from "three";
import { ROUND as TURNS } from "./body";

/**
 * A skirt, or the skirt of a dress: one piece of cloth round both legs, not half of one on each (which, walking,
 * parted up the middle and looked like shorts). It's shaped afresh to each pose: at every level the cloth goes round
 * the two thighs and straight across between them, front and back, as taut cloth does; above the hips it's the body's
 * own shape. A loose one hangs clear of the legs.
 */
export type SkirtCut = {
  /** From the hip joints down to the hem, metres. */
  length: number;
  /** From the hip joints up to its top edge, tucked just inside the cloth of the body above; it's seen from 8 mm lower. */
  top: number;
  /** How far out it goes round the body, cloth included: see body.ts `outline`. */
  body: Outline;
  /** A thigh's half width, cloth included, at `r` below its joint, and its depth behind and in front. */
  thigh: (r: number) => [width: number, back: number, front: number];
  /** How much fuller than an ellipse a thigh is there, between front and side: a share. */
  square?: (r: number) => number;
  /** How far clear of the thighs it hangs at the hem (0: it's tight). */
  loose?: number;
  /** How far down a coat over it reaches (it hangs loose from there). */
  covered?: number;
  /** Pleats round it, and how deep they are at the hem. */
  pleats?: number;
  fold?: number;
  /** One edge laid over the other down the front. */
  wrapped?: boolean;
};

/** Distances from the middle at `ROUND` even turns (body.ts), at heights above the hip joints from `low` up in `step`s. */
export type Outline = { low: number; step: number; rows: number; far: Float32Array };

/** Where a leg, or the body, is: moved from where it stands, and turned about its joint. */
export type Limb = { position: T.Vector3; rotation: T.Euler };

const APART = 0.1; // metres: each hip joint from the middle
const MOVED = 1e-4;

export function buildSkirt(cut: SkirtCut) {
  const { length, top, body, thigh, loose = 0, fold = 0, pleats = 0 } = cut;
  // points round the outside of each thigh, and across between them (enough to fold sharply, pleated)
  const ROUND = pleats > 12 ? 55 : 50, ACROSS = ROUND * 0.4, COLUMNS = 2 * (ROUND + ACROSS);
  // The levels it's shaped at (metres below the hip joints), closer together over the hips; then the hem turned under.
  const levels = [-top, -top + 0.008];
  for (let r = -top + 0.02; r < Math.min(0.14, length - 0.03); r += 0.012) levels.push(r);
  for (let n = Math.max(1, Math.ceil((length - 0.012 - levels[levels.length - 1]) / 0.024)), from = levels[levels.length - 1], k = 1; k <= n; k++)
    levels.push(from + ((length - 0.012 - from) * k) / n);
  levels.push(length);
  const rows = levels.length + 1;
  const position = new Float32Array(rows * COLUMNS * 3), normal = new Float32Array(rows * COLUMNS * 3);
  const index: number[] = [];
  for (let j = 1; j < rows; j++)
    for (let i = 0; i < COLUMNS; i++) {
      const b = j * COLUMNS + i, c = j * COLUMNS + ((i + 1) % COLUMNS);
      index.push(b - COLUMNS, c - COLUMNS, b, c - COLUMNS, c, b);
    }
  const geometry = new T.BufferGeometry();
  geometry.userData.hemStart = (rows - 1) * COLUMNS;
  geometry.setAttribute("position", new T.BufferAttribute(position, 3));
  geometry.setAttribute("normal", new T.BufferAttribute(normal, 3));
  geometry.setIndex(index);

  const at = Array.from({ length: COLUMNS }, () => ({ x: 0, z: 0, u: 0, w: 0, s: 0 }));
  const last: number[] = [];
  const inverse = new T.Matrix4(), forward = new T.Matrix4(), local = new T.Vector3();
  /** A point of the cloth out of a thigh it's in (one swung up pushes the cloth over its hip out with it). */
  const pushedBy = (leg: Limb, side: number, v: T.Vector3) => {
    if (Math.abs(leg.rotation.x) < 0.05) return;
    forward.makeRotationFromEuler(leg.rotation);
    inverse.copy(forward).transpose();
    local.set(v.x - side * APART - leg.position.x, v.y - leg.position.y, v.z - leg.position.z).applyMatrix4(inverse);
    const [tw, thick, front] = thigh(Math.max(0, -local.y)), deep = local.z < 0 ? front : thick;
    const inside = Math.hypot(local.x / tw, local.z / deep) / (1 + (cut.square?.(Math.max(0, -local.y)) ?? 0) * Math.sin(2 * Math.atan2(local.z / deep, local.x / tw)) ** 2), least = 1 - T.MathUtils.smoothstep(local.y, -0.05, 0.03);
    if (inside < 0.3 || inside >= least) return;
    local.x *= least / inside;
    local.z *= least / inside;
    local.applyMatrix4(forward);
    v.set(local.x + side * APART + leg.position.x, local.y + leg.position.y, local.z + leg.position.z);
  };
  const turned = new T.Matrix4(), p = new T.Vector3(), q = new T.Vector3(), here = new T.Vector3(), out = new T.Vector3();
  /** The cloth over the body at a height and a turn, and which way it faces there. */
  const overBody = (y: number, angle: number) => {
    const { low, step, rows: high, far } = body, up = T.MathUtils.clamp((y - low) / step, 0, high - 1.001), j = Math.floor(up), v = up - j;
    const round = T.MathUtils.euclideanModulo((angle * TURNS) / (2 * Math.PI), TURNS), i = Math.floor(round), u = round - i;
    const cell = (row: number, turn: number) => far[row * TURNS + ((i + turn + TURNS) % TURNS)];
    const along = (row: number) => cell(row, 0) * (1 - u) + cell(row, 1) * u;
    const a = along(j), b = along(j + 1), R = a + (b - a) * v, rising = (b - a) / step;
    const steep = (row: number) => ((cell(row, 1) - cell(row, -1)) * (1 - u) + (cell(row, 2) - cell(row, 0)) * u) * (TURNS / (4 * Math.PI));
    const across = steep(j) * (1 - v) + steep(j + 1) * v, cos = Math.cos(angle), sin = Math.sin(angle);
    here.set(cos * R, y, sin * R);
    out.set(R * cos + across * sin, -rising * R, R * sin - across * cos).normalize();
  };

  /** Shape it to the pose; whether that changed anything. */
  const drape = (left: Limb, right: Limb, torso: Limb, swing = 0): boolean => {
    const pose = [left, right, torso].flatMap((l) => [l.position.x, l.position.y, l.position.z, l.rotation.x, l.rotation.y, l.rotation.z]);
    if (loose) pose.push(swing);
    if (last.length && pose.every((v, i) => Math.abs(v - last[i]) < MOVED)) return false;
    last.splice(0, last.length, ...pose);
    turned.makeRotationFromEuler(torso.rotation);
    for (let j = 0; j < rows; j++) {
      const hem = j === rows - 1; // (the cloth turned under: a little up, and inside)
      const r = levels[Math.min(j, levels.length - 1)] - (hem ? 0.012 : 0);
      const down = T.MathUtils.smoothstep(r, -0.035, 0.06); // how far it's the legs' shape here, not the body's
      const deep = Math.max(0, r), square = cut.square?.(deep) ?? 0;
      const [tw, thick, front] = thigh(deep);
      // (a leg turned away from the line between the two is cut across at a slant: deeper so)
      const td = thick / Math.max(0.4, Math.cos(((left.rotation.x - right.rotation.x) / 2) * down));
      const from = (cut.covered ?? 0) - 0.03, spread = from < length ? T.MathUtils.clamp((deep - from) / (length - from), 0, 1) : 0; // (it widens evenly, once it's clear of the hips)
      const shift = swing * loose * 0.52 * spread**2;
      const slack = loose * spread * (0.55 + 0.45 * spread) - (hem ? 0.005 : 0) - (j === 0 ? 0.006 : 0);
      // each thigh's middle at this level; both seen square on, down the middle of the two of them
      const [a, b] = [left, right].map((leg, k) => {
        const turn = leg.rotation.x * down, out = leg.rotation.z * down;
        const drop = Math.cos(turn) * deep;
        return {
          x: (k ? APART : -APART) + leg.position.x + Math.sin(out) * drop,
          y: leg.position.y - Math.cos(out) * drop,
          z: leg.position.z - Math.sin(turn) * deep,
        };
      });
      const bow = ((left.rotation.x + right.rotation.x) / 2) * down;
      const cos = Math.cos(bow), sin = Math.sin(bow);
      // (along the skirt's own back-to-front, and down it)
      const za = (a.z * cos - a.y * sin) / td, zb = (b.z * cos - b.y * sin) / td;
      const ya = a.z * sin + a.y * cos, yb = b.z * sin + b.y * cos;
      const xa = a.x / tw, xb = b.x / tw;
      // the cloth leaves one thigh for the other where it's square to the line between them
      const between = Math.atan2(zb - za, xb - xa);
      for (let i = 0; i < COLUMNS; i++) {
        const v = at[i];
        // front, across to the right thigh; round it; back, across to the left; round it
        let k = i, angle: number, share: number;
        if (k < ACROSS) { angle = between - Math.PI / 2; share = k / ACROSS; }
        else if ((k -= ACROSS) < ROUND) { angle = between - Math.PI / 2 + (Math.PI * k) / ROUND; share = 1; }
        else if ((k -= ROUND) < ACROSS) { angle = between + Math.PI / 2; share = 1 - k / ACROSS; }
        else { angle = between + Math.PI / 2 + (Math.PI * (k - ACROSS)) / ROUND; share = 0; }
        const full = 1 + square * Math.sin(2 * angle) ** 2, u = Math.cos(angle) * full, w = Math.sin(angle) * full;
        // (between the thighs, the seat's roundness carries on a little way down; in front the cloth goes straight across)
        const round = w > 0 ? 4 * share * (1 - share) * 0.06 * (1 - T.MathUtils.smoothstep(deep, 0.02, 0.2)) : 0;
        const wide = Math.hypot(u / tw, w / td);
        v.u = u / tw / wide;
        v.w = w / td / wide;
        let clear = slack + shift * v.u;
        if (pleats) clear += fold * (deep / length) * (0.5 + 0.5 * Math.cos((2 * Math.PI * pleats * i) / COLUMNS));
        if (cut.wrapped && i >= ACROSS / 2 && i < ACROSS + ROUND / 2) clear += 0.005;
        v.x = (xa + (xb - xa) * share + u) * tw + v.u * clear;
        v.z = (za + (zb - za) * share + w * (1 + round) * (w < 0 ? front / thick : 1)) * td + v.w * clear;
        v.s = ya + (yb - ya) * share + 0.22 * Math.abs(shift) * (1 + Math.sign(shift)*v.u);
      }
      for (let i = 0; i < COLUMNS; i++) {
        const v = at[i], n = 3 * (j * COLUMNS + i);
        p.set(v.x, v.s * cos - v.z * sin, v.s * sin + v.z * cos);
        q.set(v.u, -v.w * sin, v.w * cos);
        if (pleats && deep) {
          // (each fold's own slope)
          const before = at[(i + COLUMNS - 1) % COLUMNS], after = at[(i + 1) % COLUMNS];
          q.set(after.z - before.z, 0, -(after.x - before.x));
          if (q.x * v.u + q.z * v.w < 0) q.negate();
          q.set(q.x, -q.z * sin, q.z * cos).normalize();
        }
        if (down < 1) {
          // the body's shape above the hips, turned with it, in the same direction from the middle
          overBody(-r, Math.atan2(v.z, v.x));
          if (j === 0) here.addScaledVector(out, -0.009);
          here.applyMatrix4(turned).add(torso.position);
          out.applyMatrix4(turned);
          p.lerpVectors(here, p, down);
          q.lerpVectors(out, q, down).normalize();
        }
        if (r > -0.085) { pushedBy(left, -1, p); pushedBy(right, 1, p); }
        if (hem) q.negate();
        position[n] = p.x; position[n + 1] = p.y; position[n + 2] = p.z;
        normal[n] = q.x; normal[n + 1] = q.y; normal[n + 2] = q.z;
      }
    }
    geometry.attributes.position.needsUpdate = geometry.attributes.normal.needsUpdate = true;
    return true;
  };
  return { geometry, drape, columns: COLUMNS, rows };
}
