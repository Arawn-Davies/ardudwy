import { expect, test } from "vitest";
import { NAME_RANGE, SHIELD_RANGE, labelRoads } from "./roadLabels";

const measure = (text: string) => text.length * 7; // (7 px a letter)
const view = { centre: { x: 0, z: 0 }, range: 1000, size: 1000 }; // 1 px a metre, (0, 0) at the middle
const at = (o: Partial<Parameters<typeof labelRoads>[0][number]> & { points: number[] }) => ({ id: "1:0", kind: "residential", width: 5, ...o });

test("a named street across the view is named once along it, at the middle of a straight enough stretch, upright", () => {
  const out = labelRoads([at({ name: "High Street", points: [-300, 0, 300, 0] })], view, "en", measure);
  expect(out).toHaveLength(1);
  expect(out[0]).toMatchObject({ text: "High Street", px: 500, py: 500, angle: 0 });
  // drawn right to left, still read left to right
  const back = labelRoads([at({ name: "High Street", points: [300, 0, -300, 0] })], view, "en", measure)[0];
  expect(back.angle).toBeCloseTo(0);
  const steep = labelRoads([at({ name: "Rhiw", points: [0, 300, 0, -300] })], view, "en", measure)[0];
  expect(Math.abs(steep.angle)).toBeCloseTo(Math.PI / 2);
});

test("a street too short on the map for its name isn't named", () =>
  expect(labelRoads([at({ name: "Ffordd Hir Iawn Wir", points: [0, 0, 60, 0] })], view, "en", measure)).toEqual([]));

test("a winding street is named along a stretch that's straight enough, not across a bend", () => {
  // two short arms at a right angle: neither long enough alone; then a long straight run
  const out = labelRoads([at({ name: "Lôn", points: [-200, -200, -170, -200, -170, -170, -170, 200] })], view, "en", measure);
  expect(out).toHaveLength(1);
  expect(out[0].px).toBeCloseTo(500 - 170);
  expect(Math.abs(out[0].angle)).toBeCloseTo(Math.PI / 2);
});

test("a street in pieces (the tiles cut it) is named once nearby, again further along", () => {
  const pieces = [at({ id: "1:0", name: "Stryd Fawr", points: [-400, 0, -250, 0] }), at({ id: "1:1", name: "Stryd Fawr", points: [-250, 0, -100, 0] }), at({ id: "1:2", name: "Stryd Fawr", points: [250, 0, 400, 0] })];
  expect(labelRoads(pieces, view, "en", measure).map((l) => l.text)).toEqual(["Stryd Fawr", "Stryd Fawr"]);
});

test("in Welsh, the Welsh name where the road has one", () => {
  const r = [at({ name: "Station Road", nameCy: "Ffordd yr Orsaf", points: [-300, 0, 300, 0] })];
  expect(labelRoads(r, view, "cy", measure)[0].text).toBe("Ffordd yr Orsaf");
  expect(labelRoads(r, view, "en", measure)[0].text).toBe("Station Road");
  expect(labelRoads([at({ nameCy: "Lôn Goed", points: [-300, 0, 300, 0] })], view, "en", measure)[0].text).toBe("Lôn Goed");
});

test("a numbered road gets its shield (green on the main roads, white on the rest), level, once nearby", () => {
  const out = labelRoads([at({ kind: "primary", ref: "A496", name: "Ffordd Harlech", points: [-300, 0, 300, 0] }), at({ kind: "secondary", ref: "B4573", points: [0, -300, 0, 300] })], view, "en", measure);
  const shields = out.filter((l) => l.shield);
  expect(shields.map((s) => [s.text, s.shield, s.angle])).toEqual([["A496", "green", 0], ["B4573", "white", 0]]);
  expect(out.filter((l) => !l.shield).map((l) => l.text)).toEqual(["Ffordd Harlech"]);
});

test("zoomed out: the shields alone, then nothing", () => {
  const r = [at({ kind: "primary", ref: "A496", name: "Ffordd Harlech", points: [-3000, 0, 3000, 0] })];
  expect(labelRoads(r, { ...view, range: NAME_RANGE * 1.5 }, "en", measure).map((l) => l.text)).toEqual(["A496"]);
  expect(labelRoads(r, { ...view, range: SHIELD_RANGE * 1.5 }, "en", measure)).toEqual([]);
});

test("roads off the map, and roads without a name or number, aren't labelled", () =>
  expect(labelRoads([at({ name: "Far Away", points: [5000, 0, 5600, 0] }), at({ points: [-300, 0, 300, 0] })], view, "en", measure)).toEqual([]));
