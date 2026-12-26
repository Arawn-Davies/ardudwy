import { expect, test } from "vitest";
import * as T from "three";
import { choices, defaults, fabric, type Appearance } from "./appearance";
import { dressFigures } from "./avatar";
import { buildHumanFigure } from "./human";
import { bodyPoints, inColour, most } from "./testPoints";

const figure = buildHumanFigure(4242, true, true);
const dress = (look: Partial<Appearance>) => { dressFigures({ ...defaults, legs: "Jeans", accessory: "None", outerwear: "None", ...look } as Appearance, figure.group); return bodyPoints(figure.group); };
const HIGH = ["Hoodie", "Raincoat", "Wool coat", "Puffer", "Moto jacket", "Leather jacket", "Denim jacket", "Field jacket", "Varsity jacket"]; // (a thick collar, or a hood)

test("shoulders slope from the neck to the arm, whatever's worn: no hump over them, no corner past them", () => {
  const across = (look: Partial<Appearance>) => {
    const points = dress(look).filter((p) => p.x > 0);
    return { reach: (y: number) => most(points.filter((p) => Math.abs(p.y - y) < 0.012), (p) => p.x),
      top: (x: number) => most(points.filter((p) => Math.abs(p.x - x) < 0.01 && p.y < 1.6), (p) => p.y) };
  };
  const bare = new Map<string, number[]>(), along = [0.1, 0.13, 0.16]; // (the height of each build's own shoulder, from the neck out)
  const check = (look: Partial<Appearance>) => {
    const label = `${look.sex}, ${look.build}, ${look.top}`, who = `${look.sex} ${look.build}`;
    if (!bare.has(who)) bare.set(who, along.map(across({ ...look, top: "Mini dress" }).top));
    const { reach, top } = across(look);
    for (let y = HIGH.includes(look.top!) ? 1.45 : 1.42; y < 1.5; y += 0.02) expect(reach(y + 0.02), `${label}: at ${y.toFixed(2)}`).toBeLessThan(reach(y) - 0.002);
    // (cloth lies on it: a puff or a board would stand up off it; a hood does lie bunched beside the neck)
    along.forEach((x, i) => { if (i || !["Hoodie", "Raincoat"].includes(look.top!)) expect(top(x) - bare.get(who)![i], `${label}: above the shoulder at ${x}`).toBeLessThan(HIGH.includes(look.top!) ? 0.045 : 0.025); });
  };
  for (const sex of choices.sex) {
    for (const top of choices.top) check({ sex, build: "Regular", top });
    for (const build of choices.build) for (const top of ["Mini dress", "Vest", "T-shirt", "Blazer"] as const) check({ sex, build, top });
  }
}, 60000);

test("cloth ends at a clean edge, not smeared into what's beside it", () => {
  for (const top of ["Mini dress", "Striped tee", "Flannel shirt", "V-neck tee", "Track jacket", "Varsity jacket"] as const) {
    dress({ sex: "Female", top, topColour: "Coral", accent: "White" });
    for (const name of ["bodySkin", "bodyCloth", "bodyWoven"]) {
      const g = (figure.group.getObjectByName(name) as T.Mesh | undefined)?.geometry;
      if (!g) continue;
      const c = g.attributes.color, index = g.index!.array;
      let smeared = 0;
      for (let i = 0; i < index.length; i += 3) for (const k of [1, 2]) if (Math.abs(c.getY(index[i + k]) / c.getX(index[i + k]) - c.getY(index[i]) / c.getX(index[i])) > 0.02) smeared++;
      expect(smeared, `${top}, ${name}`).toBe(0);
    }
  }
});

test("a T-shirt has no collar or buttons, and a shirt does", () => {
  const high = (top: Appearance["top"]) => most(dress({ top, topColour: "Coral" }).filter((p) => inColour(fabric.Coral)(p) && p.on !== "arm"), (p) => p.y);
  expect(high("Shirt")).toBeGreaterThan(high("T-shirt") + 0.015);
  const pale = inColour(0xd6cbb8), buttons = (top: Appearance["top"]) => dress({ top, topColour: "Navy", accent: "Navy" }).filter(pale).length;
  expect(buttons("T-shirt")).toBe(0);
  expect(buttons("Shirt")).toBeGreaterThan(50);
});

test("skin's left out where it's covered, and shows where it isn't", () => {
  const skin = (look: Partial<Appearance>) => dress(look).filter((p) => p.sheet === "bodySkin" && p.on !== "arm");
  // (under a jumper and jeans there's the neck, and nothing between the chest and the ankles)
  expect(skin({ top: "Jumper", legs: "Jeans" }).filter((p) => p.y > 0.2 && p.y < 1.35).length).toBe(0);
  expect(skin({ sex: "Female", top: "Baby tee", legs: "Shorts" }).filter((p) => p.y > 0.2 && p.y < 0.4).length).toBeGreaterThan(300);
});

test("ribbed crop has shoulder straps and a clear neckline beneath the chain", () => {
  const points = dress({sex:"Female",top:"Ribbed crop",topColour:"Ivory",accessory:"Chain"});
  const cloth = points.filter(p=>p.sheet==="bodyCloth" && inColour(fabric.Ivory)(p));
  expect(cloth.some(p=>p.y>1.42 && Math.abs(p.x)<0.064)).toBe(false);
  for (const side of [-1,1]) expect(cloth.some(p=>p.y>1.42 && side*p.x>0.075)).toBe(true);
  const gold = points.filter(inColour(0xe0b264)).filter(p=>p.z<0).map(p=>p.y).sort((a,b)=>a-b);
  expect(gold.length).toBeGreaterThan(100);
  for (let i=1;i<gold.length;i++) expect(gold[i]-gold[i-1]).toBeLessThan(0.009);
});
