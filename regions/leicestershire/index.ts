import { REGION_API, type Region } from "../../src/region/api";

/** Leicestershire: made by the starter kit, from national data alone (no content of its own yet). */
export const leicestershire: Region = {
  api: REGION_API,
  id: "leicestershire",
  names: { en: "Leicestershire" },
  languages: ["en"],
  worldPath: "regions/leicestershire/",
  seaLevel: 0,
  bridgeDatum: 0,
  start: { x: -1100, z: 5400, y: 80, yaw: 0, pitch: -0.1 }, // (Leicester's Clock Tower, Haymarket)
  // west past the map's edge (E 430000: x -30000), a kilometre on: Gogledd Cymru, on approach to Llanbedr
  // the East Midlands' red brick and clay tile, not Gwynedd's stone and slate; few houses painted (cream render)
  look: { wall: 0xa0523a, roof: 0x7a3b2e, paints: [0xe8dcc0, 0xeae3d2, 0xd9cdb5] },
  // the Clock Tower, where Haymarket and the Gates meet: drawn from the engine's model, not the map's block
  landmarks: [{ model: "clockTower", x: -1234, z: 5373, replaces: [233818601] }],
  neighbours: [{ region: "gogledd-cymru", leave: { edge: "west", at: -31000 }, arrive: { out: 6000, height: 450 }, scene: { en: "Flying west, to Llanbedr" } }],
};
