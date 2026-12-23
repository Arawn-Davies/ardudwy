import { region } from "../region/active";

/**
 * How the world looks and where the sea is: shared by the web game and the Switch port (which reads
 * them through the logic bundle), so the two can't drift apart.
 */

/** Metres above ordnance datum: the sea's surface (the region's). */
export const SEA_LEVEL = region().seaLevel;
/** The water's depth is read from a window of ground heights round the camera (world/waterLook.ts): this many
 * on a side, this many metres apart (4 km across). */
export const WATER_WINDOW_SIZE = 128;
export const WATER_WINDOW_STEP = 32;

/** Ground colours by land-cover class name (sRGB). Unknown classes are drawn as grass. */
export const COVER_COLOURS: Record<string, number> = {
  grass: 0x5d7b42,
  field: 0x7b964c,
  gardens: 0x657f48,
  fairway: 0x6e9a46,
  heath: 0x6d6a3c,
  woodland: 0x3d5530,
  marsh: 0x58684a,
  sand: 0xcdbf90,
  rock: 0x7b776d,
  shore: 0x9c9379,
  tarmac: 0x3e4144, // a car park (a little lighter than the roads, so its edges read)
  gravel: 0x8e877a,
  paved: 0x8f8b84, // a town's hard ground: flagstones, a square, a retail park
};

export const WALL_COLOUR = 0xa39c8f;
export const ROOF_COLOUR = 0x4a4f57; // slate
export const STRUCTURE_COLOUR = 0x8d877a; // the castle's masonry
export const ROAD_COLOUR = 0x34373a;
export const PATH_COLOUR = 0xb9ad8a;
export const WATER_COLOUR = 0x3d6a8a;
export const SEA_COLOUR = 0x4d6f86;
