import type { RegionLook } from "../../../src/region/api";

/** How Gogledd Cymru looks: the engine's houses, doors and slate steps (they were made for it), its towns split as
 * Harlech is, its upper town on the hill and its lower town on the flat by the station. */
export const look: RegionLook = {
  districts: { town: "Harlech", splitAbove: 35, upper: "Upper Town", lower: "Lower Town" },
  mapRange: 100000, // (the big map out to 100 km across: the six counties)
  // grey grit, pebbledash and white render under slate in the west; the coast's resorts rendered and brick; the
  // north-east (Wrecsam, Y Fflint) red Ruabon brick
  building: {
    mixes: {
      harlech: { gritstone: 6, pebbledash: 4, whiteRender: 4, rubble: 1, colourRender: 1 },
      west: { rubble: 2, gritstone: 3, stoneTerrace: 2, pebbledash: 4, whiteRender: 6, whitewash: 2, colourRender: 1, bungalow: 2 },
      resort: { whiteRender: 5, colourRender: 4, pebbledash: 3, redTerrace: 3, bungalow: 3, interwar: 2, postwar: 1 },
      northEast: { redTerrace: 4, darkTerrace: 3, interwar: 3, council: 3, postwar: 3, buffEstate: 2, modern: 3, pebbledash: 1, whiteRender: 1 },
    },
    areas: [
      { mix: "harlech", x: 60, z: 160, r: 900 },
      { mix: "northEast", x0: 57000, x1: 1e6, z0: -1e6, z1: 1e6 },
      { mix: "resort", x0: 12000, x1: 57000, z0: -60000, z1: -43500 },
    ],
    base: "west",
    stoneBarns: 0.6,
  },
};
