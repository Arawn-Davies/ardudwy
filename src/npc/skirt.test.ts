import * as T from "three";
import { expect, test } from "vitest";
import { defaults } from "./appearance";
import { dressFigures } from "./avatar";
import { buildHumanFigure } from "./human";
import { createLocomotion } from "./locomotion";
import { HIP } from "./body";
import { bodyPoints, most } from "./testPoints";

const outfit = (top: "Mini dress" | "Ribbed crop", legs: "Mini skirt" | "Pleated skirt") => {
  const figure = buildHumanFigure(4242, true, true);
  dressFigures({ ...defaults, sex: "Female", top, legs }, figure.group);
  return figure;
};
const skirtOf = (figure: ReturnType<typeof outfit>) => figure.group.getObjectByName("skirt") as T.Mesh;
const drape = (figure: ReturnType<typeof outfit>) => (skirtOf(figure).userData.drape as () => boolean)();
/** How many of a leg's points are out through its skirt: past the cloth, from the middle of the thigh at their own level. */
const outside = (figure: ReturnType<typeof outfit>, side: "left" | "right", hem: number) => {
  figure.group.updateMatrixWorld(true);
  const ray = new T.Raycaster(), skirt = skirtOf(figure), thigh = figure.group.getObjectByName(side + "Leg")!.parent!;
  (skirt.material as T.Material).side = T.DoubleSide;
  const at = new T.Vector3(), axis = new T.Vector3();
  let out = 0;
  bodyPoints(figure.group).forEach((p, i) => {
    if (i % 5 || p.bone !== side + "Thigh") return;
    figure.group.localToWorld(at.set(p.x, p.y, p.z));
    thigh.worldToLocal(axis.copy(at));
    if (axis.y > -0.08 || axis.y < -hem + 0.03) return;
    thigh.localToWorld(axis.set(0, axis.y, 0));
    const reach = axis.distanceTo(at);
    // (from the thigh's own middle out to its skin: the cloth isn't met on the way)
    ray.set(axis, at.clone().sub(axis).normalize());
    const hit = ray.intersectObject(skirt)[0];
    if (hit && hit.distance < reach - 0.002) out++;
  });
  return out;
};

test("a dress goes round both legs in one piece, and neither leg carries a half of it", () => {
  const figure = outfit("Mini dress", "Mini skirt");
  const g = skirtOf(figure).geometry, p = g.attributes.position;
  let low = 0;
  for (let i = 0; i < p.count; i++) low = Math.min(low, p.getY(i));
  expect(low).toBeLessThan(-0.23);
  const hem = Array.from({ length: p.count }, (_, i) => i).filter((i) => p.getY(i) < low + 0.001);
  expect(Math.min(...hem.map((i) => p.getX(i)))).toBeLessThan(-0.15);
  expect(Math.max(...hem.map((i) => p.getX(i)))).toBeGreaterThan(0.15);
  // straight across the front between the legs, not in round each of them
  for (const i of hem.filter((i) => Math.abs(p.getX(i)) < 0.08 && p.getZ(i) < 0)) expect(p.getZ(i)).toBeLessThan(-0.07);
  // the legs are bare below the hips
  const coral = new T.Color(0xf35e65);
  dressFigures({ ...defaults, sex: "Female", top: "Mini dress", topColour: "Coral", legs: "Mini skirt", legColour: "Coral" }, figure.group);
  const legs = bodyPoints(figure.group).filter((p) => p.on === "leg" && p.y < HIP - 0.05);
  expect(legs.length).toBeGreaterThan(1000);
  for (const { rgb } of legs) expect(Math.abs(rgb[0] - coral.r) + Math.abs(rgb[2] - coral.b)).toBeGreaterThan(0.05);
});

test("walking and running, the legs stay inside it", () => {
  for (const [top, legs, hem] of [["Mini dress", "Mini skirt", 0.25], ["Ribbed crop", "Pleated skirt", 0.37]] as const) {
    const figure = outfit(top, legs);
    const step = createLocomotion(figure);
    for (const speed of [1.4, 5]) {
      for (let k = 0; k < 60; k++) {
        step(0, -speed / 30, 1 / 30, 0);
        if (k < 20 || k % 4) continue;
        drape(figure);
        expect(outside(figure, "left", hem) + outside(figure, "right", hem), `${legs} at ${speed} m/s, frame ${k}`).toBe(0);
      }
    }
  }
}, 30000);

test("it's flush with the bodice above it, whose own lower edge stays in under it", () => {
  for (const build of ["Slim", "Regular", "Full"] as const) {
    const figure = buildHumanFigure(4242, true, true);
    dressFigures({ ...defaults, sex: "Female", build, top: "Mini dress", legs: "Mini skirt", topColour: "Coral", legColour: "Coral" }, figure.group);
    drape(figure);
    const p = skirtOf(figure).geometry.attributes.position, bodice = bodyPoints(figure.group, ["bodyCloth"]).filter((v) => v.y < HIP + 0.1);
    const skirt = Array.from({ length: p.count }, (_, i) => ({ x: p.getX(i), y: p.getY(i), z: p.getZ(i) }));
    const level = <P extends { y: number }>(points: P[], y: number) => points.filter((v) => Math.abs(v.y - y) < 0.006);
    // (the skirt's top rows are at 4 cm: the bodice there, and the skirt's cloth 1 cm down)
    for (const of of [(v: { x: number }) => v.x, (v: { x: number }) => -v.x]) expect(Math.abs(most(level(skirt, 0.03) as never, of as never) - most(level(bodice, HIP + 0.052), of)), build).toBeLessThan(0.008);
    for (const of of [(v: { z: number }) => v.z, (v: { z: number }) => -v.z]) expect(Math.abs(most(level(skirt, 0.03) as never, of as never) - most(level(bodice, HIP + 0.052), of)), build).toBeLessThan(0.008);
  }
});

test("a coat hangs over it, and nothing of it comes through", () => {
  const figure = buildHumanFigure(4242, true, true);
  for (const legs of ["Tennis skirt", "Pleated skirt", "Midi skirt", "Mini skirt"] as const) for (const [outerwear, hem] of [["Raincoat", 0.139], ["Wool coat", 0.23]] as const) {
    dressFigures({ ...defaults, sex: "Female", top: "T-shirt", legs, outerwear }, figure.group);
    figure.group.updateMatrixWorld(true);
    (skirtOf(figure).userData.drape as () => boolean)();
    // (the skirt first, then the skirt of the coat)
    const [skirt, coat] = figure.group.children.filter((c) => c.name === "skirt") as T.Mesh[], p = skirt.geometry.attributes.position;
    (coat.material as T.Material).side = T.DoubleSide;
    const ray = new T.Raycaster(), at = new T.Vector3(), axis = new T.Vector3();
    let through = 0;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > 0 || p.getY(i) < -hem + 0.015) continue;
      skirt.localToWorld(at.fromBufferAttribute(p, i));
      skirt.localToWorld(axis.set(0, p.getY(i), 0));
      const reach = axis.distanceTo(at);
      ray.set(axis, at.clone().sub(axis).normalize());
      const hits = ray.intersectObject(coat);
      if (hits.length && hits[hits.length - 1].distance < reach) through++;
    }
    expect(through, `${legs} under ${outerwear}`).toBe(0);
  }
}, 60000);

test("sat down, it lies along the thighs", () => {
  const figure = outfit("Mini dress", "Mini skirt");
  figure.sit();
  expect(drape(figure)).toBe(true);
  const p = skirtOf(figure).geometry.attributes.position;
  let front = 0, low = 0;
  for (let i = 0; i < p.count; i++) { front = Math.min(front, p.getZ(i)); low = Math.min(low, p.getY(i)); }
  expect(front).toBeLessThan(-0.23);
  expect(low).toBeGreaterThan(-0.17);
});

test("it faces outwards all round, and is only shaped again when the pose changes", () => {
  const figure = outfit("Mini dress", "Mini skirt");
  const g = skirtOf(figure).geometry, p = g.attributes.position, n = g.attributes.normal, index = g.getIndex()!;
  const [a, b, c, m] = [0, 1, 2, 3].map(() => new T.Vector3());
  let wrong = 0;
  for (let t = 0; t < index.count; t += 3) {
    const [i, j, k] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    if (Math.max(i, j, k) >= g.userData.hemStart) continue; // (the hem, turned under)
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, j); c.fromBufferAttribute(p, k);
    m.fromBufferAttribute(n, i);
    if (b.sub(a).cross(c.sub(a)).dot(m) < 0) wrong++;
  }
  expect(wrong).toBe(0);
  for (let i = 0; i < n.count; i++) expect(m.fromBufferAttribute(n, i).length()).toBeCloseTo(1, 3);
  expect(drape(figure)).toBe(false);
  figure.sit();
  expect(drape(figure)).toBe(true);
  expect(drape(figure)).toBe(false);
});

test("changing out of it takes it off", () => {
  const figure = outfit("Mini dress", "Mini skirt");
  dressFigures({ ...defaults, sex: "Female" }, figure.group);
  expect(skirtOf(figure)).toBeUndefined();
});

test("loose hems sway below a fixed waist and stop updating at rest", () => {
  const figure = outfit("Ribbed crop", "Pleated skirt");
  drape(figure);
  const p = skirtOf(figure).geometry.attributes.position;
  const rest = p.array.slice();
  figure.group.userData.hemSwing = 0.6;
  expect(drape(figure)).toBe(true);
  expect(p.getX(0)).toBe(rest[0]);
  expect(p.array.some((v,i) => Math.abs(v-rest[i]) > 0.009)).toBe(true);
  figure.group.userData.hemSwing = 0;
  expect(drape(figure)).toBe(true);
  // Tinting translates the initial float32 mesh to hip height and back.
  expect(p.array.every((v,i) => Math.abs(v-rest[i]) < 1e-6)).toBe(true);
  expect(drape(figure)).toBe(false);
});
