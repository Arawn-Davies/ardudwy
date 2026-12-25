/** The map's look: the land, water, roads (main and small) and buildings. The native ports' map is baked to the same. */
export const MAP_STYLE = {
  land: "#3f5a35",
  water: "#3d6a8a",
  /** The line along the coast, between the sea and the land (seaMap.ts). */
  coast: "#e4d8b0",
  road: "#d9d6cf",
  smallRoad: "#b9ad8a",
  building: "#8a857c",
  /** The airfield's tarmac: runways, taxiways and aprons. */
  airfield: "#6b6e72",
  /** Roads drawn thin, in the small colour. */
  small: ["footway", "path", "steps", "track", "bridleway", "cycleway"],
  /** The narrowest a road is drawn (pixels), small and main. */
  minSmall: 1.5,
  minMain: 4,
};
