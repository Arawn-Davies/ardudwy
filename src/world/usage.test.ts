import { expect, test } from "vitest";
import { parseBuildings } from "./buildings";
import { calledOf, isWaitingShelter, useOf } from "./usage";

const sq = (s: number) => [0, 0, s, 0, s, s, 0, s];
test.each([
  ["Victoria Park Health Centre", "clinic"], ["Spar", "shop"], ["Iceland", "shop"], ["Church Farm", "home"], ["Llyfrgell Harlech Library", "library"],
  ["Church Hall", "hall"], ["Village Hall", "hall"], ["St Mary's Church", "chapel"], ["Capel Moreia", "chapel"], ["Masjid Umar", "mosque"],
  ["Old School House", "home"], ["Ysgol Ardudwy", "school"], ["The Lion Inn", "pub"], ["Little Acorns Day Nursery", "school"], ["Caffi Castell", "cafe"],
  ["Rattray Lecture Theatre", "school"], ["Smith Motors", "workshop"], ["Phoenix House", "home"], ["Post Office", "shop"], ["Mineshaft", "store"],
] as const)("%s, mapped only as a building, is a %s", (name, use) => {
  expect(useOf({ kind: "yes", name, points: sq(12) })).toBe(use);
});
test("a kind that says what it is wins over the name; nothing to go on is a house, or offices if it's huge", () => {
  expect(useOf({ kind: "house", name: "The Old Surgery", points: sq(12) })).toBe("home");
  expect(useOf({ kind: "yes", points: sq(9) })).toBe("home");
  expect(useOf({ points: sq(40) })).toBe("office");
});
test("you're told its name, never the map's 'yes'", () => {
  expect(calledOf({ kind: "yes", name: "Victoria Park Health Centre", points: sq(20) })).toBe("Victoria Park Health Centre");
  expect(calledOf({ kind: "yes", points: sq(9) })).toBe("a house");
});
test("a tram shelter is a roof on posts at a shelter's height, with no front door; an air raid shelter is left alone", () => {
  expect(isWaitingShelter("Air Raid Shelter")).toBe(false);
  const [b, c] = parseBuildings({ buildings: [
    { id: 1, base: 55.25, top: 68.08, floor: 56.5, kind: "yes", name: "Western Boulevard Tram Shelter", points: sq(4), door: [2, 0] },
    { id: 2, base: 0, top: 6, kind: "yes", name: "Air Raid Shelter", points: sq(4), door: [2, 0] },
  ] });
  expect(b.kind).toBe("roof");
  expect(b.door).toBeUndefined();
  expect(b.top - b.floor!).toBeLessThan(3.5);
  expect(c.door).toBeDefined();
});
