import { expect, test } from "vitest";
import { DELAY_CHANCE, REPLACE_CHANCE, boardFor, servicesFor, timeAt } from "./timetable";

const rail = {
  points: [0, 0, 10000, 0],
  at: [0, 10000],
  length: 10000,
  stations: [
    { name: "South", x: 0, z: 0, along: 0 },
    { name: "Middle", x: 5000, z: 0, along: 5000 },
    { name: "North", x: 10000, z: 0, along: 10000 },
  ],
  platforms: [], platformWidths: [],
  crossings: [],
};

test("services leave each end of the line through the day, the same every time for a given day", () => {
  const s = servicesFor(3, rail);
  expect(s.some((x) => x.dir === 1)).toBe(true);
  expect(s.some((x) => x.dir === -1)).toBe(true);
  expect(Math.min(...s.map((x) => x.depart))).toBeGreaterThanOrEqual(6 * 60);
  expect(Math.max(...s.map((x) => x.depart))).toBeLessThanOrEqual(22 * 60);
  expect(servicesFor(3, rail)).toEqual(s);
});

test("nearly every train is late (96%), and well over half are replaced by a bus (60%)", () => {
  let late = 0, replaced = 0, n = 0;
  for (let day = 0; day < 200; day++)
    for (const s of servicesFor(day, rail)) {
      n++;
      if (s.delay > 0) late++;
      if (s.replaced) replaced++;
    }
  expect(DELAY_CHANCE).toBe(0.96);
  expect(REPLACE_CHANCE).toBe(0.6);
  expect(late / n).toBeGreaterThan(0.93);
  expect(late / n).toBeLessThan(0.99);
  expect(replaced / n).toBeGreaterThan(0.55);
  expect(replaced / n).toBeLessThan(0.65);
});

test("a service calls at each station later the further along it is", () => {
  const s = servicesFor(1, rail).find((x) => x.dir === 1)!;
  expect(timeAt(s, rail, "South")).toBe(s.depart);
  expect(timeAt(s, rail, "Middle")!).toBeGreaterThan(s.depart);
  expect(timeAt(s, rail, "North")!).toBeGreaterThan(timeAt(s, rail, "Middle")!);
});

test("a station's board shows the next departures in order, with their state", () => {
  const board = boardFor("Middle", 7 * 60, 5, rail, 4);
  expect(board.length).toBeGreaterThan(0);
  expect(board.length).toBeLessThanOrEqual(4);
  for (let i = 1; i < board.length; i++) expect(board[i].due).toBeGreaterThanOrEqual(board[i - 1].due);
  for (const row of board) {
    expect(row.due).toBeGreaterThanOrEqual(7 * 60 - 30);
    expect(["South", "North"]).toContain(row.to);
    expect(/On time|Delayed \d+ min|Rail replacement bus/.test(row.status)).toBe(true);
  }
});

test("after midnight the boards still show the evening's trains that haven't called yet", () => {
  const day = 20000;
  // yesterday's 22:00 northbound reaches Middle (5 km on) at about 00:22 tonight
  const late = servicesFor(day - 1, rail).find((s) => s.dir === 1 && s.depart === 22 * 60)!;
  expect(timeAt(late, rail, "Middle")! - 1440).toBeGreaterThan(5);
  const rows = boardFor("Middle", 5, day, rail, 20);
  expect(rows.some((row) => row.service.id === late.id)).toBe(true);
});

test("times wrap round midnight: yesterday's late trains read 23:53, and 1439.6 is 00:00", async () => {
  const { hhmm } = await import("./timetable");
  expect(hhmm(-7)).toBe("23:53");
  expect(hhmm(1439.6)).toBe("00:00");
  expect(hhmm(9 * 60 + 5)).toBe("09:05");
});
