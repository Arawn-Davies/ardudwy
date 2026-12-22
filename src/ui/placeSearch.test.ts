import { expect, test } from "vitest";
import { foldName, searchPlaces } from "./placeSearch";

const at = (name: string, kind: string, x = 0, z = 0) => ({ name, kind, x, z });
const names = (r: { name: string }[]) => r.map((p) => p.name);

test("names are matched without their accents, case or the kind of apostrophe", () => {
  expect(foldName("Borth-y-Gêst")).toBe("borth-y-gest");
  expect(foldName("Cae’r Gors")).toBe("cae'r gors");
  const places = [at("Caersŵs", "village"), at("Cae’r Gors", "farm"), at("Llyn Glâs", "water")];
  expect(names(searchPlaces(places, "caersws", { x: 0, z: 0 }))).toEqual(["Caersŵs"]);
  expect(names(searchPlaces(places, "cae'r", { x: 0, z: 0 }))).toEqual(["Cae’r Gors"]);
  expect(names(searchPlaces(places, "GLAS", { x: 0, z: 0 }))).toEqual(["Llyn Glâs"]);
});

test("the whole name first, then names starting so, then a word in them starting so, then anywhere in them", () => {
  const places = [at("Llanharlech", "village"), at("Harlech Woods", "wood"), at("Harlech", "town"), at("Morfa Harlech", "village")];
  expect(names(searchPlaces(places, "harlech", { x: 0, z: 0 }))).toEqual(["Harlech", "Harlech Woods", "Morfa Harlech", "Llanharlech"]);
});

test("among equal matches, towns before villages before the rest, then the nearest", () => {
  const places = [at("Pen-y-bryn", "farm", 100, 0), at("Pen-y-bryn", "hamlet", 9000, 0), at("Pen-y-bryn", "hamlet", 300, 0), at("Penrhyn", "town", 5000, 0)];
  const r = searchPlaces(places, "pen", { x: 0, z: 0 });
  expect(r.map((p) => [p.name, p.kind, p.x])).toEqual([["Penrhyn", "town", 5000], ["Pen-y-bryn", "hamlet", 300], ["Pen-y-bryn", "hamlet", 9000], ["Pen-y-bryn", "farm", 100]]);
});

test("nothing typed, nothing found; and no more than asked for", () => {
  const places = Array.from({ length: 30 }, (_, i) => at(`Llan${i}`, "village", i, 0));
  expect(searchPlaces(places, "  ", { x: 0, z: 0 })).toEqual([]);
  expect(searchPlaces(places, "zzz", { x: 0, z: 0 })).toEqual([]);
  expect(searchPlaces(places, "llan", { x: 0, z: 0 })).toHaveLength(8);
  expect(searchPlaces(places, "llan", { x: 0, z: 0 }, 3)).toHaveLength(3);
});
