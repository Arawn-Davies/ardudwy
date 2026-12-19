import { REGION_API, type Region } from "../../src/region/api";

/** Gogledd Cymru (North Wales): built so far along the Ardudwy coast, from Abermaw to Porthmadog, and inland to Bala. */
export const gogleddCymru: Region = {
  api: REGION_API,
  id: "gogledd-cymru",
  names: { en: "North Wales", cy: "Gogledd Cymru" },
  languages: ["cy", "en"],
  worldPath: "regions/gogledd-cymru/",
  seaLevel: 0.4,
  bridgeDatum: 0,
  // south-west of Harlech's castle, level with its towers, looking north-east at it
  start: { x: -250, z: 250, y: 75, yaw: -Math.PI / 4, pitch: -0.05 },
};
