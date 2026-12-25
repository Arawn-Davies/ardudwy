// Bodies bent by their bones (src/npc/body.ts), on the CPU.
#pragma once

#include "render.h"

#include <cstdint>
#include <vector>

/** A body as it was modelled, the four bones each of its points goes with, and its share of each. */
struct Body {
  Geometry rest, posed;
  std::vector<uint8_t> bone;
  std::vector<float> share;
  /** Whether there's one: four of each to a point, and no bone past `bones`. */
  bool good(size_t bones) const;
  /** `posed` to where the bones are: 16 numbers a bone, by columns. */
  void bend(const std::vector<float>& matrices);
};
