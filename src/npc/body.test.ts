import { expect, test } from "vitest";
import * as T from "three";
import { BONES, bodyForm, boneMatrices, cloth, cut, dressed, HIP, isoline, outline, ROUND } from "./body";
import { buildHumanFigure } from "./human";

const builds = ["Regular", "Slim", "Athletic", "Broad", "Full"] as const;

test("the body is one closed surface but for its neck and ankles, right side out, on both sexes and every build", () => {
  for (const sex of ["Female", "Male"] as const) for (const build of builds) {
    const form = bodyForm(sex, build), edges = new Map<number, number>(), n = form.skin.length / 3;
    let volume = 0;
    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
    for (let i = 0; i < form.index.length; i += 3) {
      const t = [form.index[i], form.index[i + 1], form.index[i + 2]];
      a.fromArray(form.skin, 3 * t[0]); b.fromArray(form.skin, 3 * t[1]); c.fromArray(form.skin, 3 * t[2]);
      volume += a.dot(b.cross(c)) / 6;
      for (let k = 0; k < 3; k++) { const p = t[k], q = t[(k + 1) % 3], key = Math.min(p, q) * n + Math.max(p, q); edges.set(key, (edges.get(key) ?? 0) + 1); }
    }
    expect(volume, `${sex} ${build}`).toBeGreaterThan(0.04);
    expect(volume, `${sex} ${build}`).toBeLessThan(0.13);
    // (open edges only round the neck and in the shoes)
    for (const [key, count] of edges) if (count === 1) { const y = form.skin[3 * (key % n) + 1]; expect(y > 1.45 || y < 0.12, `${sex} ${build}: a hole at ${y}`).toBe(true); }
    expect(Math.max(...edges.values())).toBe(2);
  }
});

test("each point goes with its bones, its shares adding up to one, left and right alike", () => {
  const form = bodyForm("Female", "Regular"), { bone, share } = form;
  for (let i = 0; i < form.skin.length / 3; i++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += share[4 * i + k];
    expect(sum).toBeCloseTo(1, 4);
    const x = form.skin[3 * i], most = BONES[bone[4 * i]];
    if (Math.abs(x) > 0.02 && share[4 * i] > 0.8 && /left|right/.test(most ?? "")) expect(most!.startsWith(x > 0 ? "right" : "left")).toBe(true);
  }
});

test("standing, the bones leave it as it is; an elbow bent square keeps its thickness and the arm its length", () => {
  const figure = buildHumanFigure(1, true, true), form = bodyForm("Male", "Regular");
  figure.fit(form.at);
  figure.animate(0);
  const held = boneMatrices(figure.group), one = new T.Matrix4();
  for (let k = 0; k < held.length / 16; k++) {
    one.fromArray(held, 16 * k);
    const e = one.elements;
    for (let i = 0; i < 16; i++) expect(e[i]).toBeCloseTo(i % 5 ? 0 : 1, 5);
  }
  const elbow = figure.group.getObjectByName("rightElbow")!;
  elbow.rotation.x = Math.PI / 2;
  const p = dressed(form.skin, form.bone, form.share, boneMatrices(figure.group));
  // its narrowest across the crease, straight and bent
  const thick = (at: Float32Array) => {
    const [ex, ey, ez] = form.at.elbow;
    let least = Infinity;
    for (let i = 0; i < at.length / 3; i++) if (form.arm[i] > 0.9 && form.skin[3 * i] > 0 && Math.abs(form.skin[3 * i + 1] - ey) < 0.006) least = Math.min(least, 0 * ex + Math.hypot(at[3 * i + 1] - ey, at[3 * i + 2] - ez));
    return least;
  };
  expect(thick(p)).toBeGreaterThan(thick(form.skin) * 0.8);
});

test("cloth is cut clean along a line, and lies clear of the skin all over", () => {
  const form = bodyForm("Female", "Athletic"), shirt = cloth(form, "all", () => 0.01, 6), height = (k: number) => shirt.pool.at[3 * k + 1] - HIP;
  for (let i = 0; i < form.skin.length / 3; i += 7) {
    // each of its points is outside the skin it came from
    const d = [0, 1, 2].reduce((s, a) => s + (shirt.pool.at[3 * i + a] - form.skin[3 * i + a]) * form.normal[3 * i + a], 0);
    expect(d).toBeGreaterThan(0.004);
  }
  const { inside, outside, edge } = cut(shirt.pool, shirt.faces, (_x, y) => y - 0.1);
  expect(inside.length).toBeGreaterThan(3000);
  expect(outside.length).toBeGreaterThan(3000);
  for (const k of inside) expect(height(k)).toBeGreaterThan(0.1 - 1e-6);
  for (const k of outside) expect(height(k)).toBeLessThan(0.1 + 1e-6);
  for (const k of edge) expect(height(k)).toBeCloseTo(0.1, 5);
});

test("a sheet over part of the body is the same as one over all of it, away from its own edges", () => {
  const form = bodyForm("Female", "Full"), ease = (_x: number, y: number) => 0.008 + 0.01 * Math.max(0, y);
  const all = cloth(form, "all", ease), part = cloth(form, "neck", ease);
  expect(part.pool.count).toBeLessThan(all.pool.count / 5);
  const near = (x: number, y: number, z: number) => { let best = Infinity; for (let k = 0; k < all.pool.count; k++) best = Math.min(best, Math.hypot(all.pool.at[3 * k] - x, all.pool.at[3 * k + 1] - y, all.pool.at[3 * k + 2] - z)); return best; };
  for (let i = 0; i < part.pool.count; i += 41) {
    const [x, y, z] = part.pool.at.subarray(3 * i, 3 * i + 3);
    if (y - HIP > 0.4 && y - HIP < 0.6 && part.pool.arm[i] < 0.2) expect(near(x, y, z)).toBeLessThan(1e-5);
  }
});

test("a line round the legs comes back as a ring round each, in order", () => {
  const form = bodyForm("Male", "Broad"), skin = cloth(form, "all", () => 0, 0);
  const rings = isoline(skin.pool, skin.faces, (_x, y) => y + 0.4); // (one round each thigh)
  expect(rings.length).toBe(2);
  const ring = rings[0];
  expect(ring.length).toBeGreaterThan(40);
  for (let i = 0; i < ring.length; i++) expect(ring[i].distanceTo(ring[(i + 1) % ring.length])).toBeLessThan(0.03);
});

test("the way round the hips is measured at every turn, and matches the skin", () => {
  const form = bodyForm("Female", "Slim"), skin = cloth(form, "hips", () => 0), far = outline(skin.pool, skin.faces, 0, 0.02, 4);
  for (let j = 0; j < 4; j++) {
    const [width, front, back] = form.girth(j * 0.02);
    for (let i = 0; i < ROUND; i++) expect(far[j * ROUND + i]).toBeGreaterThan(0.05);
    expect(Math.max(...far.subarray(j * ROUND, (j + 1) * ROUND))).toBeLessThan(width + 0.01);
    expect(far[j * ROUND + ROUND / 4]).toBeGreaterThan(back - 0.04); // (behind, between the two sides of the seat)
    expect(far[j * ROUND + (3 * ROUND) / 4]).toBeCloseTo(-front, 1);
  }
});

test("a thigh is measured evenly all the way down, whoever's it is", () => {
  // (a coat or a skirt hangs round these sizes: a jump in them is a ragged hem)
  for (const sex of ["Female", "Male"] as const) for (const build of ["Regular", "Slim", "Athletic", "Broad", "Full"] as const) {
    const form = bodyForm(sex, build);
    for (let y = 0; y > -0.4; y -= 0.01) {
      const here = form.girth(y), next = form.girth(y - 0.01);
      here.forEach((v, i) => expect(Math.abs(v - next[i]), `${sex} ${build} at ${y.toFixed(2)}`).toBeLessThan(0.005));
      expect(form.full(y), `${sex} ${build} at ${y.toFixed(2)}`).toBeLessThan(0.3);
    }
  }
});

test("a trouser leg hangs straight past the ankle, not out along the foot", () => {
  for (const sex of ["Female", "Male"] as const) {
    const { pool } = cloth(bodyForm(sex, "Regular"), "lower", () => 0.02, 6, undefined, -0.72), deep = (y: number) => {
      let least = Infinity, most = -Infinity;
      for (let i = 0; i < pool.count; i++) if (Math.abs(pool.at[3 * i + 1] - HIP - y) < 0.012) { least = Math.min(least, pool.at[3 * i + 2]); most = Math.max(most, pool.at[3 * i + 2]); }
      return most - least;
    };
    expect(deep(-0.72)).toBeGreaterThan(0.08);
    expect(Math.abs(deep(-0.83) - deep(-0.72)), sex).toBeLessThan(0.01);
  }
});
