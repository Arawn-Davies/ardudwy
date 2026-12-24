import * as T from "three";
import { expect, test } from "vitest";
import { choices, defaults } from "./appearance";
import { dressFigures } from "./avatar";
import { buildHumanFigure } from "./human";

const TOPS = ["Mini dress", "Bikini top", "Ribbed crop", "Vest", "Evening dress"] as const;
const figure = buildHumanFigure(4242, true, true);
/** Each point of a part, in the figure's own metres (the ground at 0), with its colour. */
function points(name: string) {
  const mesh = figure.group.getObjectByName(name) as T.Mesh, { position: p, color: c } = mesh.geometry.attributes;
  const at = new T.Vector3(mesh.parent!.position.x, mesh.parent!.position.y, 0);
  return Array.from({ length: p.count }, (_, i) => ({ x: p.getX(i) + at.x, y: p.getY(i) + at.y, z: p.getZ(i), rgb: [c.getX(i), c.getY(i), c.getZ(i)] }));
}
const every = (check: (label: string) => void) => {
  for (const sex of choices.sex) for (const build of choices.build) for (const top of TOPS) {
    dressFigures({ ...defaults, sex, build, top, topColour: "Coral", legs: "Jeans", accessory: "None", outerwear: "None" }, figure.group);
    check(`${sex}, ${build}, ${top}`);
  }
};

test("bare shoulders slope from the neck to the arm: no hump over them, no corner past them", () => {
  every((label) => {
    const body = points("torso"), arm = points("rightArm");
    const top = Math.max(...arm.map((v) => v.y));
    expect(top, `${label}: the arm's top`).toBeGreaterThan(1.46);
    expect(top, `${label}: the arm's top, under the collar`).toBeLessThan(1.505);
    // the body's outline goes in all the way up from there, and nowhere past the arm
    const reach = (points: { x: number; y: number }[], y: number, within = 0.012) => Math.max(0, ...points.filter((v) => Math.abs(v.y - y) < within).map((v) => v.x));
    for (let y = 1.38; y < 1.5; y += 0.02) expect(reach(body, y), `${label}: the body at ${y.toFixed(2)}`).toBeLessThan(reach(arm, Math.min(y, 1.44), 0.03) - 0.02);
    for (let y = 1.48; y < 1.52; y += 0.01) expect(reach(body, y + 0.02), `${label}: sloping at ${y.toFixed(2)}`).toBeLessThan(reach(body, y) - 0.008);
  });
});

test("sleeves are set into the same slope: no puffs, boards or corners over a shoulder, whatever's worn", () => {
  const sleeved = choices.top.filter((top) => !(TOPS as readonly string[]).includes(top));
  for (const sex of choices.sex) for (const build of choices.build) for (const top of sleeved) {
    dressFigures({ ...defaults, sex, build, top, legs: "Jeans", accessory: "None", outerwear: "None" }, figure.group);
    const label = `${sex}, ${build}, ${top}`, body = points("torso"), arm = points("rightArm"), high = Math.max(...arm.map((v) => v.y));
    expect(high, `${label}: the sleeve's top`).toBeGreaterThan(1.46);
    expect(high, `${label}: the sleeve's top`).toBeLessThan(1.52);
    const reach = (points: { x: number; y: number }[], y: number, within: number) => Math.max(0, ...points.filter((v) => Math.abs(v.y - y) < within).map((v) => v.x));
    for (let y = 1.38; y < 1.47; y += 0.02) expect(reach(body, y, 0.012), `${label}: the body at ${y.toFixed(2)}`).toBeLessThan(reach(arm, Math.min(y, 1.44), 0.03) - 0.015);
    expect(reach(body, 1.53, 0.012), `${label}: at the collar`).toBeLessThan(0.12);
  }
}, 30000);

test("a T-shirt has no collar or buttons, and a shirt does", () => {
  const size = (top: (typeof choices.top)[number]) => {
    dressFigures({ ...defaults, top, legs: "Jeans", accessory: "None", outerwear: "None" }, figure.group);
    return points("torso").length;
  };
  expect(size("T-shirt")).toBe(size("Long sleeve tee"));
  expect(size("Shirt")).toBeGreaterThan(size("T-shirt"));
});

test("its cloth ends at a clean edge, not smeared into the skin", () => {
  every((label) => {
    const mesh = figure.group.getObjectByName("torso") as T.Mesh, index = mesh.geometry.index!, body = points("torso");
    let smeared = 0;
    for (let t = 0; t < index.count; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => body[index.getX(t + k)]);
      if (a.y < 1.32) continue;
      for (const v of [b, c]) if (Math.abs(v.rgb[1] / v.rgb[0] - a.rgb[1] / a.rgb[0]) > 0.05) smeared++;
    }
    expect(smeared, label).toBe(0);
  });
});
