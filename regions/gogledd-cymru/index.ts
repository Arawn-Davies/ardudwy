import { REGION_API, type Region } from "../../src/region/api";
import { dewi } from "./content/dewi";
import { dialogue } from "./content/dialogue";
import { about, airfield, barbedWire, carPound, pubs, reservoir, spots } from "./content/places";
import { look } from "./content/look";
import { busEncounters } from "./content/services";
import { harlechPlan, harlechTowers } from "./content/structures";
import { loadingCy, loadingEn, placesCy } from "./content/text";

/** Gogledd Cymru (North Wales): built so far along the Ardudwy coast, from Abermaw to Porthmadog, and inland to Bala. */
export const gogleddCymru: Region = {
  api: REGION_API,
  id: "gogledd-cymru",
  teleportNames: ["Harlech"],
  names: { en: "North Wales", cy: "Gogledd Cymru" },
  languages: ["cy", "en"],
  worldPath: "regions/gogledd-cymru/",
  seaLevel: 0.4,
  bridgeDatum: 0,
  // the one map: Y Gororau, on the same National Grid origin, and Leicestershire next to it, moved west by whole 4 km
  // squares to stand where the A5 comes out of Shropshire
  joins: [{ region: "y-gororau", x: 0, z: 0, backdrop: false }, { region: "leicestershire", x: 131072, z: 8192 }],
  // south-west of Harlech's castle, level with its towers, looking north-east at it
  start: { x: -250, z: 250, y: 75, yaw: -Math.PI / 4, pitch: -0.05 },
  // east past the map's edge (E 350000: x 91900), a kilometre on: Leicestershire, on approach to East Midlands
  neighbours: [{ region: "leicestershire", leave: { edge: "east", at: 92900 }, arrive: { out: 6000, height: 450, by: { x: -14636, z: -16151 } }, scene: { en: "Flying east, to East Midlands Airport", cy: "Hedfan i'r dwyrain, i Faes Awyr Dwyrain Canolbarth Lloegr" } }],
  // (the native ports' new game: in Harlech, below the castle)
  walkStart: { x: 109, z: 140 },
  text: { loading: { en: loadingEn, cy: loadingCy }, cy: placesCy },
  dialogue,
  characters: [dewi],
  pubs,
  busEncounters,
  carPound,
  barbedWire,
  privateZones: [reservoir],
  airfield,
  spots,
  about,
  look,
  // the Maid of Harlech, the P-38 in the sands of Morfa Harlech, where Cadw schedules her (ME269, SH 55998 32744)
  // Pont y Borth. Midpoints of the paired A5 carriageways at the portals
  // in the region's OpenStreetMap snapshot (ways 1174528522/23 and 1174528517/18).
  suspensionSpans: [{
    from: [-2466.365, -40230.485], to: [-2381.7525, -40076.1725],
    // Surveyed ground at the two ends of the approach roads in the installed terrain.
    approaches: [[-2523.21, -40336.1, 28.32], [-2349.1, -40017.33, 22.83]],
  }],
  landmarks: [{ model: "maidOfHarlech", x: 255998 - 258100, z: 331250 - 332744, heading: 0.6 }],
  structures: { "Castell Harlech": { plan: harlechPlan, towers: harlechTowers } },
};
