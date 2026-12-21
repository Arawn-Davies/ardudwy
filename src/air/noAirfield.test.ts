import { expect, test } from "vitest";
import { createAirport } from "./airport";

test("with no airfield there's nothing to fly or take: no flights, no fleet parked anywhere", () => {
  const added: unknown[] = [];
  const airport = createAirport(undefined, () => 0, (o) => added.push(o), () => {}, 0);
  expect(airport.flights).toEqual([]);
  expect(airport.fleet).toEqual([]);
  expect(airport.parkingSlots).toEqual([]);
  expect(added).toEqual([]);
});
