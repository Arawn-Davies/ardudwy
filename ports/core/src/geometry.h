// Meshes on the CPU: the world's (baked, pack.*), the sea, the player.
#pragma once

#include "render.h"
#include "script.h"

#include <string>
#include <unordered_map>

/** The colours (sRGB hex), from the shared look (src/shared/look.ts) through the logic bundle. */
struct Look {
  std::unordered_map<std::string, uint32_t> cover;
  uint32_t wall = 0, roof = 0, road = 0, path = 0, water = 0, sea = 0;
};
void setLook(const Look& l);
const Look& look();

/**
 * A mesh from arrays the shared code built (src/shared/port.ts): its own colours if it has them, else
 * `hex`; `glow` makes it light up after dark (window glass).
 */
Geometry fromArrays(const Arrays& a, uint32_t hex, float glow = 0);
/** The sea: a square `half` metres each way round (0, 0), at `level`. */
Geometry seaMesh(float half, float level);
/**
 * Coarser versions of a terrain grid (a regular N by N grid of points, with or without a skirt hanging
 * down round its edge), as BOTW's far terrain: every 2nd, 4th and 8th point, the skirt kept so a coarse
 * tile beside a finer one shows no gap. Added to `g.lods`; anything not such a grid is left alone.
 * Returns how many versions were added.
 */
int addGridLods(Geometry& g);
/**
 * A tree's stand-in for far away: its canopy as an eight-sided solid (its bounds, its average colour) on a
 * stub of trunk; a tenth of the triangles. Empty if `g` has none.
 */
Geometry farShape(const Geometry& g);
/** A person, about 1.8 m tall, facing -z, standing on y = 0. */
Geometry figureMesh(uint32_t top, uint32_t legs);
