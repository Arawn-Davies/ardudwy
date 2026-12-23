import { expect, test } from "vitest";
import { LOOKS, photoOptions } from "./materials";
import { eryriLookTable, lookPhoto } from "./applyLook";
import type { Look } from "./materials";

test("Classic: a look's own photograph when photos are wanted, none when not", () => {
  expect(lookPhoto("wall", true, false)).toEqual({ set: "tiles130", opts: photoOptions(LOOKS.wall.photo!) });
  expect(lookPhoto("wall", false, false)).toBeUndefined();
  expect(lookPhoto("road-unpaved", true, false)).toBeUndefined(); // (it has no photograph: its detail)
});

test("ERYRI: the scans at their size in metres, the ground's steep parts in cliff rock, weathered", () => {
  const ground = lookPhoto("ground", true, true)!;
  expect(ground.set).toBe("grass_ground");
  expect(ground.opts).toMatchObject({ metres: 3.8, gain: 7.4, packed: true, weathering: true, from: "above" });
  expect(ground.cliff).toBe("rock_face_03");
  expect(lookPhoto("wall", true, true)).toMatchObject({ set: "mossy_stone_wall", opts: { metres: 2.8, gain: 12 } });
  expect(lookPhoto("wall", true, true)!.cliff).toBeUndefined();
  for (const look of ["ground-covered", "road-paved", "castle", "roof"] as const) expect(lookPhoto(look, true, true)!.opts.packed).toBe(true);
  // (a look with no scan keeps its own photograph, weathered as the rest)
  expect(lookPhoto("road-unpaved", true, true)).toBeUndefined();
});

test("the native ports' ERYRI table: each look with a scan, as lookPhoto gives it, and the sets it needs", () => {
  const { looks, sets } = eryriLookTable();
  expect(Object.keys(looks).sort()).toEqual(["castle", "ground", "ground-covered", "road-paved", "roof", "wall"]);
  for (const [look, spec] of Object.entries(looks)) {
    const p = lookPhoto(look as Look, true, true)!;
    expect(spec).toEqual({ set: p.set, ...p.opts, ...(p.cliff ? { cliff: p.cliff } : {}) });
  }
  expect(sets.sort()).toEqual(["asphalt_02", "castle_wall_slates", "grass_ground", "mossy_stone_wall", "rock_face_03", "roof_slates_02"]);
  // (plain JSON: what the bake writes as looks-eryri.json)
  expect(JSON.parse(JSON.stringify(looks))).toEqual(looks);
});
