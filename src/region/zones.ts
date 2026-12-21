import { canCross, gateHint, newGate, operateGate } from "../world/reservoir";
import { type ReservoirGate, buildReservoirGate } from "../world/reservoirGate";
import { region } from "./active";
import type { PrivateZone } from "./api";

/** How near the gate counts as at it (to use it, or be told what it'll do), and how far off counts as gone. */
const AT_GATE = 3.5;
const WALKED_OFF = 30;

/**
 * A region's private land and its gate (the reservoir above Harlech: you hold the key), as both games run it: who's
 * inside, who may cross, what pressing E at the gate does, and the one reminder if you walk off and leave it
 * open or unlocked. With no zone, nowhere is inside, there's no gate, and anything may cross.
 */
export function privateZone(zone: PrivateZone | undefined) {
  const gate = newGate();
  const at = zone?.gate ?? { x: NaN, z: NaN };
  let inside: (x: number, z: number) => boolean = () => false;
  let warned = false;
  return {
    /** The gate's place, and its state (locked, open). */
    at,
    gate,
    /** Whether (x, z) is on the private land. */
    inside: (x: number, z: number) => inside(x, z),
    /** The private land's test, once the water and the public roads are known (publicLand.ts). */
    setInside(test: (x: number, z: number) => boolean) {
      if (zone) inside = test;
    },
    nearGate: (x: number, z: number) => Math.hypot(x - at.x, z - at.z) < AT_GATE,
    /** What pressing E at the gate will do next. */
    hint: () => gateHint(gate),
    /** Press E at the gate: unlock, open, shut, lock, in turn; what happened. */
    operate(): string {
      warned = false;
      return operateGate(gate);
    },
    /** Whether a mover may go from `from` to `to`: freely on either side, across only through the open gate. */
    canCross: (from: { x: number; z: number }, to: { x: number; z: number }) => !zone || canCross(from, to, inside, gate, at),
    /** Walked off (at x, z) leaving the gate open or unlocked: what to be told, once. */
    leftBehind(x: number, z: number): string | undefined {
      if (!zone || gate.locked || warned) return undefined;
      if (Math.hypot(x - at.x, z - at.z) <= WALKED_OFF || inside(x, z)) return undefined;
      warned = true;
      return gate.open ? "You've left the reservoir gate open." : "You've left the reservoir gate unlocked.";
    },
    /** The gate's meshes, hung in its gateway on `ground` (none with no zone). */
    buildGate: (ground: (x: number, z: number) => number): ReservoirGate | undefined => (zone ? buildReservoirGate(ground, zone) : undefined),
  };
}

export type Zone = ReturnType<typeof privateZone>;

/** The region's private zone (the first it names), or none. */
export const regionZone = (): Zone => privateZone(region().privateZones?.[0]);
