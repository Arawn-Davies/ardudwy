import { expect, test } from "vitest";
import { type Neighbour, approach, carried, carry, leaving } from "./travel";

const east: Neighbour = { region: "leicestershire", leave: { edge: "east", at: 36000 }, arrive: { out: 6000, height: 450 }, scene: { en: "Flying east" } };
const west: Neighbour = { region: "gogledd-cymru", leave: { edge: "west", at: -31000 }, arrive: { out: 6000, height: 450 }, scene: { en: "Flying west" } };

test("you leave for a neighbour flying past its edge, only in the air", () => {
  expect(leaving([east], 36500, 0, true)).toBe(east);
  expect(leaving([east], 35500, 0, true)).toBeUndefined();
  expect(leaving([east], 36500, 0, false)).toBeUndefined(); // (driving off the map isn't a way out)
  expect(leaving([west], -31500, 900, true)).toBe(west);
  expect(leaving([], 99999, 0, true)).toBeUndefined();
  const north: Neighbour = { ...east, leave: { edge: "north", at: -10000 } };
  expect(leaving([north], 0, -10001, true)).toBe(north);
  expect(leaving([{ ...east, leave: { edge: "south", at: 9000 } }], 0, 9001, true)?.region).toBe("leicestershire");
});

test("you arrive on approach to the longest runway: out along its line, up, heading down it", () => {
  // a short runway north-south, a long one west-east from x 0 to 3000
  const a = approach([{ points: [500, 0, 500, 900] }, { points: [0, 100, 1500, 100, 3000, 100] }], 6000, 450)!;
  expect(a.x).toBeCloseTo(-6000, 3);
  expect(a.z).toBeCloseTo(100, 3);
  expect(a.height).toBe(450);
  // heading east: facing (-sin h, -cos h) = (1, 0)
  expect(-Math.sin(a.heading)).toBeCloseTo(1, 6);
  expect(-Math.cos(a.heading)).toBeCloseTo(0, 6);
  expect(approach([], 6000, 450)).toBeUndefined();
});

test("what you carry across (money, wanted level, the time, the weather, the plane) is taken up only by where it's going, and soon", () => {
  const now = 1_000_000;
  const going = { from: "gogledd-cymru", to: "leicestershire", cash: 420, wanted: 2, minutes: 600, day: 20807, weather: "rain", kind: "light", out: 6000, height: 450 };
  const text = carry(going, now);
  expect(carried(text, "leicestershire", now + 2000)).toEqual(going);
  expect(carried(text, "gogledd-cymru", now + 2000)).toBeUndefined(); // (meant for the other)
  expect(carried(text, "leicestershire", now + 10 * 60_000)).toBeUndefined(); // (stale: a page opened later)
  expect(carried("not json", "leicestershire", now)).toBeUndefined();
  expect(carried(null, "leicestershire", now)).toBeUndefined();
  expect(carried(JSON.stringify({ to: "leicestershire", at: now, cash: "lots" }), "leicestershire", now)).toBeUndefined();
});

test("the expanded Welsh map stays playable through Wrecsam and transfers beyond its east edge",async()=>{
  const {gogleddCymru}=await import("../../regions/gogledd-cymru");
  const links=gogleddCymru.neighbours!;
  for(const x of [36501,75000,91904]) expect(leaving(links,x,0,true)).toBeUndefined();
  expect(leaving(links,92901,0,true)?.region).toBe("leicestershire");
  expect(leaving(links,92901,0,false)).toBeUndefined();
});
