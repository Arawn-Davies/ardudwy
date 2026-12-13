// Building the world's meshes on the CPU: terrain, roads, buildings, water, the sea, the player.
#pragma once

#include "render.h"
#include "script.h"
#include "world.h"

#include <string>
#include <unordered_map>

/** The colours (sRGB hex), from the shared look (src/shared/look.ts) through the logic bundle. */
struct Look {
  std::unordered_map<std::string, uint32_t> cover;
  uint32_t wall = 0, roof = 0, road = 0, path = 0, water = 0, sea = 0;
};
void setLook(const Look& l);
const Look& look();

/** Tile `index` of the coarse terrain (every 4 m x `stride`), coloured by its land cover. */
Geometry terrainTile(World& w, int index, int stride);
/** The backdrop: the hills and sea bed beyond the tiles (every 100 m x `stride`), lowered a little. */
Geometry backdropMesh(const World& w, int stride);
/** Roads and paths with a point inside the square (x0, z0)-(x1, z1), laid on the ground. */
Geometry roadsIn(const World& w, float x0, float z0, float x1, float z1);
/**
 * A mesh from arrays the shared code built (src/shared/port.ts): its own colours if it has them, else
 * `hex`; `glow` makes it light up after dark (window glass).
 */
Geometry fromArrays(const Arrays& a, uint32_t hex, float glow = 0);
/** Lakes and the reservoir, flat at their level. */
Geometry waterMesh(const World& w);
/** The sea: a square `half` metres each way round (0, 0), at `level`. */
Geometry seaMesh(float half, float level);
/** A person, about 1.8 m tall, facing -z, standing on y = 0. */
Geometry figureMesh(uint32_t top, uint32_t legs);

/** Ear clipping: triangles (indices into the polygon's points) for a simple polygon of n points. */
std::vector<uint32_t> triangulate(const std::vector<float>& xz);
