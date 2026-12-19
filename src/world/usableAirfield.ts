import type { Airfield } from "./world";

/** An airfield read from airfield.json, if it is one: with a runway (a region without an airfield writes one with
 * none, and no fleet is parked or flown from it). The web game's and the ports'. */
export function usableAirfield(json: unknown): Airfield | undefined {
  const a = json as Airfield | null | undefined;
  return a && Array.isArray(a.runways) && a.runways.length > 0 ? a : undefined;
}
