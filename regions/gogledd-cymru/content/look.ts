import type { RegionLook } from "../../../src/region/api";

/** How Gogledd Cymru looks: the engine's houses, doors and slate steps (they were made for it), its towns split as
 * Harlech is, its upper town on the hill and its lower town on the flat by the station. */
export const look: RegionLook = {
  districts: { town: "Harlech", splitAbove: 35, upper: "Upper Town", lower: "Lower Town" },
  mapRange: 100000, // (the big map out to 100 km across: the six counties)
};
