import { REGION_API, type Region } from "../../src/region/api";

/** Test Dolgellau: made by the starter kit, from national data alone (no content of its own yet). */
export const testDolgellau: Region = {
  api: REGION_API,
  id: "test-dolgellau",
  names: { en: "Test Dolgellau" },
  languages: ["en"],
  worldPath: "regions/test-dolgellau/",
  seaLevel: 0,
  bridgeDatum: 0,
  start: { x: 50, z: 0, y: 120, yaw: 0, pitch: -0.2 },
};
