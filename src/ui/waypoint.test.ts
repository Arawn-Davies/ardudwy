import { expect, test } from "vitest";
import { ARRIVE, arrived, distanceText, edgePin, routePoints, strayed, toggleWaypoint, wayDue } from "./waypoint";

test("a click on the map sets the waypoint there; a click on it again (near enough, for the zoom) clears it", () => {
  const a = toggleWaypoint(undefined, { x: 100, z: 200 }, 10);
  expect(a).toEqual({ x: 100, z: 200 });
  expect(toggleWaypoint(a, { x: 105, z: 196 }, 10)).toBeUndefined();
  expect(toggleWaypoint(a, { x: 300, z: 200 }, 10)).toEqual({ x: 300, z: 200 }); // elsewhere: moved
});

test("you've arrived within a few car lengths of it", () => {
  expect(arrived({ x: 0, z: 0 }, { x: ARRIVE - 1, z: 0 })).toBe(true);
  expect(arrived({ x: 0, z: 0 }, { x: ARRIVE + 1, z: 0 })).toBe(false);
});

test("the route drawn runs from you, along the roads, to the waypoint; straight there if there's no road way", () => {
  expect(routePoints([{ x: 10, z: 0 }, { x: 50, z: 0 }], { x: 0, z: 0 }, { x: 60, z: 5 })).toEqual([0, 0, 10, 0, 50, 0, 60, 5]);
  expect(routePoints(undefined, { x: 0, z: 0 }, { x: 60, z: 5 })).toEqual([0, 0, 60, 5]);
});

test("off the route by more than a street's width (a wrong turn), it's worked out again", () => {
  const route = [0, 0, 100, 0, 100, 100];
  expect(strayed(route, { x: 50, z: 10 })).toBe(false);
  expect(strayed(route, { x: 105, z: 60 })).toBe(false);
  expect(strayed(route, { x: 50, z: 80 })).toBe(true);
  expect(strayed([], { x: 0, z: 0 })).toBe(true);
});

test("the distance as the HUD gives it: metres close, kilometres further", () => {
  expect(distanceText(42.4)).toBe("40 m");
  expect(distanceText(950)).toBe("950 m");
  expect(distanceText(1234)).toBe("1.2 km");
  expect(distanceText(23456)).toBe("23 km");
});

test("off the round corner map, the waypoint is pinned to its edge, in its direction", () => {
  expect(edgePin(110, 60, 220)).toEqual({ px: 110, py: 60, pinned: false });
  const p = edgePin(110, -500, 220);
  expect(p.pinned).toBe(true);
  expect(p.px).toBeCloseTo(110);
  expect(p.py).toBeCloseTo(110 - (110 - 10));
});

test("the way there: flying, straight every frame; on the ground, by road when it's due, and at once after flying", () => {
  const ground = { flying: false, flown: false, since: 0.2, strayed: false, roadsChanged: false };
  expect(wayDue({ ...ground, flying: true })).toBe("straight"); // (in the air: no roads, whatever's due)
  expect(wayDue({ ...ground, flying: true, since: 5, strayed: true })).toBe("straight");
  expect(wayDue(ground)).toBeUndefined(); // (the road route kept: nothing's changed)
  expect(wayDue({ ...ground, since: 2 })).toBeUndefined(); // (due, but still on it)
  expect(wayDue({ ...ground, since: 2, strayed: true })).toBe("road");
  expect(wayDue({ ...ground, since: 2, roadsChanged: true })).toBe("road");
  expect(wayDue({ ...ground, since: 0.5, strayed: true })).toBeUndefined(); // (at most once a second)
  expect(wayDue({ ...ground, flown: true })).toBe("road"); // (just landed: by road straight away)
});
