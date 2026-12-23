import type * as THREE from "three";
import { chaseCamera } from "../player/walker";
import { BOATS, type Boat, type BoatKind, newBoat, stepBoat, windAt } from "./boat";
import { buildBoat, trimToWind } from "./boatModel";
import { moorings } from "./moorings";

/** How far from a boat's middle, beyond half its length, you can board it, metres (from a quay or the bank, or
 * swimming alongside). */
export const BOARD_REACH = 4;
/** Where you sit in each kind, in its own frame (z along, aft +; y up from the waterline). */
const SEAT: Record<BoatKind, { z: number; y: number }> = {
  rowing: { z: 0.05, y: 0.3 },
  dinghy: { z: 0.25, y: 0.3 },
  motor: { z: 0.15, y: 0.75 },
  yacht: { z: 0.32, y: 0.85 },
  jetski: { z: 0.12, y: 0.45 },
};

/**
 * The boats at their moorings, the web game's and the port's alike: drawn (added by `add`: the scene, or the
 * port's movers), each stepped every frame (the one you're in by your input, the rest lying where they are,
 * bobbing), their sails trimmed to the wind and their oars rowing.
 */
export function createBoats(add: (o: THREE.Object3D) => void) {
  const list = moorings.map((m, mooring) => {
    const mesh = buildBoat(m.kind);
    add(mesh);
    return { mooring, boat: newBoat(m.kind, m.x, m.z, m.heading) as Boat, mesh };
  });
  let stroke = 0;
  return {
    list,
    /** The boat within reach of (x, z), or -1. */
    near(x: number, z: number): number {
      let best = -1, bestD = Infinity;
      for (const [i, { boat }] of list.entries()) {
        const d = Math.hypot(boat.x - x, boat.z - z);
        if (d < BOATS[boat.kind].length / 2 + BOARD_REACH && d < bestD) {
          best = i;
          bestD = d;
        }
      }
      return best;
    },
    /** Step them all: `boarded` the one you're in (-1: none), steered by `input`; `surface` the water's level. */
    step(dt: number, t: number, minutes: number, surface: (x: number, z: number) => number | undefined, boarded: number, input: { throttle: number; steer: number }): "grounded" | undefined {
      const wind = windAt(minutes);
      let out: "grounded" | undefined;
      stroke += dt * 2.5 * Math.abs(input.throttle);
      for (const [i, { boat, mesh }] of list.entries()) {
        const r = stepBoat(boat, i === boarded ? input : { throttle: 0, steer: 0 }, dt, surface, wind, t);
        if (i === boarded) out = r;
        mesh.position.set(boat.x, boat.y, boat.z);
        mesh.rotation.y = boat.heading;
        if (boat.kind === "yacht") {
          trimToWind(mesh, boat.heading, wind.from);
          mesh.traverse((o) => {
            if (o.name === "sail") o.visible = boat.sail; // (down: furled, it motors)
          });
        }
        if (boat.kind === "rowing")
          mesh.traverse((o) => {
            if (o.name === "oar") o.rotation.y = i === boarded ? Math.sin(stroke) * 0.5 * Math.sign(o.position.x) : 0; // (the oars sweep as you row)
          });
      }
      return out;
    },
    /** The yacht's sail down or up again (Space, or A); its new state, or undefined if boat `i` has none. */
    toggleSail(i: number): boolean | undefined {
      const { boat } = list[i];
      if (boat.kind !== "yacht") return undefined;
      boat.sail = !boat.sail;
      return boat.sail;
    },
    /** Where you sit in boat `i`, in the world, facing its way. */
    seat(i: number): { x: number; y: number; z: number; heading: number } {
      const { boat } = list[i], s = SEAT[boat.kind], L = BOATS[boat.kind].length;
      const fx = -Math.sin(boat.heading), fz = -Math.cos(boat.heading);
      return { x: boat.x - fx * s.z * L, y: boat.y + s.y, z: boat.z - fz * s.z * L, heading: boat.heading };
    },
    /** The camera behind boat `i` and over it, turned to `yaw`. */
    camera(i: number, yaw: number, pitch: number, zoom = 1): THREE.Vector3 {
      const { boat } = list[i], L = BOATS[boat.kind].length;
      return chaseCamera({ x: boat.x, y: boat.y + 1, z: boat.z }, yaw, pitch, (L * 1.3 + 5) * zoom, 1.5);
    },
  };
}
export type Boats = ReturnType<typeof createBoats>;
