import { expect, test } from "vitest";
import { CRIME, crime, newHavoc, newWanted, stepHavoc, stepWanted, wreak } from "./wanted";

test("you start with no one looking for you", () => expect(newWanted().level).toBe(0));

test("a crime nobody sees changes nothing", () => {
  const w = newWanted();
  crime(w, CRIME.shooting, false);
  expect(w.level).toBe(0);
});

test("a witnessed crime raises the level to its seriousness", () => {
  const w = newWanted();
  crime(w, CRIME.assault, true);
  expect(w.level).toBe(1);
  crime(w, CRIME.shooting, true);
  expect(w.level).toBe(2);
  crime(w, CRIME.killing, true);
  expect(w.level).toBe(3);
});

test("repeating crimes at your level pushes it up, to five at most", () => {
  const w = newWanted();
  for (let i = 0; i < 20; i++) crime(w, CRIME.assault, true);
  expect(w.level).toBe(5);
});

test("staying out of sight of the police long enough lowers the level one step at a time", () => {
  const w = newWanted();
  crime(w, CRIME.killing, true);
  stepWanted(w, 10, true);
  expect(w.level).toBe(3); // still seen
  stepWanted(w, 19, false);
  expect(w.level).toBe(3);
  stepWanted(w, 2, false);
  expect(w.level).toBe(2);
  stepWanted(w, 21, false);
  expect(w.level).toBe(1);
  stepWanted(w, 15, true); // seen again: the clock starts over
  stepWanted(w, 15, false);
  expect(w.level).toBe(1);
});

test("clearing the level resets everything", () => {
  const w = newWanted();
  crime(w, CRIME.killing, true);
  w.level = 0;
  stepWanted(w, 100, false);
  expect(w.level).toBe(0);
});

test("one more crime at your level does not raise it; it takes a few", () => {
  const w = newWanted();
  crime(w, CRIME.shooting, true);
  crime(w, CRIME.shooting, true);
  crime(w, CRIME.shooting, true);
  expect(w.level).toBe(2);
  crime(w, CRIME.shooting, true);
  expect(w.level).toBe(3);
});

test("stealing a car in front of someone earns a wanted level; unseen, it doesn't", () => {
  const seen = newWanted();
  crime(seen, CRIME.carTheft, true);
  expect(seen.level).toBe(1);
  const unseen = newWanted();
  crime(unseen, CRIME.carTheft, false);
  expect(unseen.level).toBe(0);
});

test("a knock or two is let go; a lot of damage in a short while has the police called, once", () => {
  const h = newHavoc();
  expect(wreak(h, 20, true)).toBe(false); // (into something at about 22 mph)
  expect(wreak(h, 20, true)).toBe(false);
  expect(wreak(h, 20, true)).toBe(true);
  expect(wreak(h, 20, true)).toBe(false); // (it starts again from nothing)
});

test("damage is forgotten with time", () => {
  const h = newHavoc();
  wreak(h, 45, true);
  stepHavoc(h, 60);
  expect(wreak(h, 30, true)).toBe(false);
  stepHavoc(h, 1000);
  expect(h.done).toBe(0);
});

test("damage nobody knows of isn't reported, until someone sees you at it", () => {
  const h = newHavoc();
  for (let i = 0; i < 10; i++) expect(wreak(h, 50, false)).toBe(false);
  expect(wreak(h, 0, true)).toBe(false); // (no more than a bump)
  expect(wreak(h, 10, true)).toBe(true);
});
