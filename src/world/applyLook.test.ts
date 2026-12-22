import { expect, test } from "vitest";
import { LOOKS, photoOptions } from "./materials";
import { lookPhoto } from "./applyLook";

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
