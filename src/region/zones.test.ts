import { expect, test } from "vitest";
import { privateZone } from "./zones";

const reservoir = { water: 9, gate: { x: 100, z: 0 }, gatewayHalf: 1.9, wall: [98, 0, 102, 0] as [number, number, number, number] };
// the private land: everything north of the wall (z < 0)
const north = (_x: number, z: number) => z < 0;

test("a private zone's gate unlocks only with the key, and warns once when left open or unlocked", () => {
  const zone = privateZone(reservoir);
  zone.setInside(north);
  expect(zone.nearGate(101, 1)).toBe(true);
  expect(zone.nearGate(110, 1)).toBe(false);
  expect(zone.hint()).toBe("E: unlock the gate (you have the key)");
  // locked: no way through, even at the gate
  expect(zone.canCross({ x: 100, z: 1 }, { x: 100, z: -1 })).toBe(false);
  expect(zone.operate()).toBe("You unlock the gate.");
  expect(zone.canCross({ x: 100, z: 1 }, { x: 100, z: -1 })).toBe(false);
  expect(zone.operate()).toBe("You open the gate.");
  expect(zone.canCross({ x: 100, z: 1 }, { x: 100, z: -1 })).toBe(true);
  expect(zone.canCross({ x: 0, z: 1 }, { x: 0, z: -1 })).toBe(false); // (over the wall, not through the gate)
  // walked off with it open: told once
  expect(zone.leftBehind(160, 40)).toBe("You've left the reservoir gate open.");
  expect(zone.leftBehind(160, 40)).toBeUndefined();
  zone.operate(); // shut
  expect(zone.leftBehind(160, 40)).toBe("You've left the reservoir gate unlocked.");
  zone.operate(); // lock
  expect(zone.leftBehind(160, 40)).toBeUndefined();
});

test("with no private zone, there's no gate, nowhere's inside, and anything may cross", () => {
  const zone = privateZone(undefined);
  expect(zone.nearGate(0, 0)).toBe(false);
  expect(zone.inside(0, 0)).toBe(false);
  expect(zone.canCross({ x: 0, z: 1 }, { x: 0, z: -1 })).toBe(true);
  expect(zone.leftBehind(100, 100)).toBeUndefined();
  expect(zone.buildGate(() => 0)).toBeUndefined();
});
