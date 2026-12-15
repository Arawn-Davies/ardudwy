import { expect, test } from "vitest";
import { LOOKS, photoOptions } from "./materials";

test("the ground: grass photo by its brightness from above, else earth grain", () => {
  expect(LOOKS.ground).toEqual({
    photo: { set: "grass004", metres: 4, from: "above", colour: "brightness", wash: 0, relief: 0.6, gain: 2 },
    detail: { kind: "ground", metres: 7, strength: 0.5, from: "above" },
  });
  expect(LOOKS["ground-covered"].detail?.strength).toBe(0.55);
  expect(LOOKS["ground-covered"].photo).toEqual(LOOKS.ground.photo);
});

test("roads: paved ones the asphalt photo (else tarmac grain), the rest earth grain", () => {
  expect(LOOKS["road-paved"]).toEqual({
    photo: { set: "asphalt031", metres: 3, from: "above", colour: "photo", wash: 0.6, relief: 0.5, gain: 2 },
    detail: { kind: "tarmac", metres: 2.5, strength: 0.55, from: "above" },
  });
  expect(LOOKS["road-unpaved"]).toEqual({ detail: { kind: "ground", metres: 4, strength: 0.45, from: "above" } });
});

test("walls, roofs and the castle: stone, slate and masonry photos (else their grain), from all sides", () => {
  expect(LOOKS.wall).toEqual({
    photo: { set: "tiles130", metres: 2.6, from: "all sides", colour: "photo", wash: 0.85, relief: 0.9, gain: 2 },
    detail: { kind: "stone", metres: 3.2, strength: 0.55, from: "all sides" },
  });
  expect(LOOKS.roof.photo).toEqual({ set: "roofingtiles003", metres: 2.2, from: "all sides", colour: "photo", wash: 0.35, relief: 1, gain: 3.2 });
  expect(LOOKS.roof.detail).toEqual({ kind: "slate", metres: 2.4, strength: 0.6, from: "all sides" });
  expect(LOOKS.castle.photo).toEqual({ set: "tiles130", metres: 3.5, from: "all sides", colour: "photo", wash: 0.9, relief: 1, gain: 2 });
  expect(LOOKS.castle.detail).toEqual({ kind: "stone", metres: 4, strength: 0.6, from: "all sides" });
});

test("leaves: only grain; glass and the rest: neither", () => {
  expect(LOOKS.leaves).toEqual({ detail: { kind: "ground", metres: 1.6, strength: 0.7, from: "all sides" } });
  expect(LOOKS.glass).toEqual({});
  expect(LOOKS.plain).toEqual({});
});

test("a look's photo, as photo.ts's options", () => {
  expect(photoOptions(LOOKS.roof.photo!)).toEqual({ metres: 2.2, from: "all sides", colour: "photo", wash: 0.35, relief: 1, gain: 3.2 });
});

test("a mesh's look from its material's name: one of the looks, else plain", async () => {
  const { lookOf } = await import("./materials");
  expect(lookOf("wall")).toBe("wall");
  expect(lookOf("road-paved")).toBe("road-paved");
  expect(lookOf("")).toBe("plain");
  expect(lookOf("something else")).toBe("plain");
  expect(lookOf(undefined)).toBe("plain");
});
