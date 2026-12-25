import gardens from "./gardens.json";
import infill from "./west-knighton.json";
import { REGION_API, type Region } from "../../src/region/api";

/** Leicestershire: made by the starter kit, from national data alone (no content of its own yet). */
export const leicestershire: Region = {
  api: REGION_API,
  // (both fitted to the map's own houses by scripts/fit-gardens.mjs)
  infill,
  gardens,
  railProfile: [
    [-811,9450,73.05],[-788.74,9568,73.42],[-780.36,9614,73.56],
    [-764.16,9722,73.92],[-741.96,9869,74.32],[-717.95,10067,74.94],
  ],
  railCuttings: [{x:-760,z:9722,halfWidth:46,halfLength:21,height:73.92}],
  id: "leicestershire",
  teleportNames: ["Leicestershire", "Leics"],
  names: { en: "Leicestershire" },
  languages: ["en"],
  worldPath: "regions/leicestershire/",
  seaLevel: 0,
  bridgeDatum: 0,
  start: { x: -1226, z: 5384, y: 80, yaw: 0, pitch: -0.1 }, // (Leicester's Clock Tower, Haymarket)
  // west past the map's edge (E 430000: x -30000), a kilometre on: Gogledd Cymru, on approach to Llanbedr, beside Harlech
  look: {
    // the city's Victorian brick, terraces round it, then the thirties' and post-war estates; brick villages beyond
    building: {
      mixes: {
        centre: { victorianCity: 5, stoneCity: 4, modernCity: 3, concreteCity: 3 },
        terraces: { redTerrace: 6, darkTerrace: 5, interwarBrick: 1, modern: 1 },
        suburbs: { interwar: 5, interwarBrick: 4, council: 4, postwar: 3, redTerrace: 1, buffEstate: 1, modern: 1 },
        knighton: { interwar: 4, interwarBrick: 6, council: 5, postwar: 1 },
        county: { redTerrace: 4, interwarBrick: 3, interwar: 2, postwar: 4, buffEstate: 3, modern: 5, council: 2, whiteRender: 1 },
      },
      areas: [
        { mix: "centre", x: -1226, z: 5384, r: 750 },
        { mix: "terraces", x: -1226, z: 5700, r: 2400 },
        { mix: "knighton", x: -700, z: 9650, r: 900 },
        { mix: "suburbs", x: -1226, z: 5700, r: 8000 },
      ],
      base: "county",
      stoneBarns: 0,
    },
  },
  // the Clock Tower, where Haymarket and the Gates meet: drawn from the engine's model, not the map's block
  landmarks: [{ model: "clockTower", x: -1234, z: 5373, replaces: [233818601] }],
  neighbours: [{ region: "gogledd-cymru", leave: { edge: "west", at: -31000 }, arrive: { out: 6000, height: 450 }, scene: { en: "Flying west, to Harlech", cy: "Hedfan i'r gorllewin, i Harlech" } }],
};
