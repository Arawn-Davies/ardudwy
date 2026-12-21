import { ROOF_COLOUR, WALL_COLOUR } from "../shared/look";
import type { Region, RegionLook } from "./api";

/**
 * How the engine dresses a region that says nothing of its own look: painted houses, front doors, slate steps,
 * terraced houses 5.5 m wide, and the big map zoomed out to 12 km. A region's own look (`Region.look`) overrides
 * each part; towns are split into upper and lower only where the region says so.
 */
export const ENGINE_LOOK: Required<Omit<RegionLook, "districts">> & Pick<RegionLook, "districts"> = {
  // cream, white, pale grey, and a few pastels
  paints: [0xeae3d2, 0xf2efe8, 0xdcd8cf, 0xe8dcc0, 0xd9e2e3, 0xe9d7cf, 0xe2e6d3],
  doors: [0x1f3a5f, 0x5a1e24, 0x2e4a2e, 0x3a3a3a, 0xf0ece2, 0x6b4a2a, 0x2a5a66, 0x7a6a1e],
  // slate
  step: 0x6d6f73,
  // (a LiDAR footprint takes in the back extensions: up to 12.5 m deep)
  terraceHouse: { width: 5.5, depth: [5, 12.5] },
  mapRange: 12000,
  wall: WALL_COLOUR,
  roof: ROOF_COLOUR,
  districts: undefined,
};

/** `r`'s look: its own where it has one, the engine's for the rest. */
export function resolvedLook(r: Region): typeof ENGINE_LOOK {
  return { ...ENGINE_LOOK, ...r.look };
}
