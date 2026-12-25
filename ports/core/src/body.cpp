#include "body.h"

#include <algorithm>
#include <cmath>

bool Body::good(size_t bones) const {
  const size_t n = rest.v.size() * 4;
  return n && bone.size() == n && share.size() == n && *std::max_element(bone.begin(), bone.end()) < bones;
}

void Body::bend(const std::vector<float>& matrices) {
  if (!good(matrices.size() / 16)) return;
  if (posed.v.size() != rest.v.size()) posed = rest;
  const float* all = matrices.data();
  const uint8_t* b = bone.data();
  const float* s = share.data();
  for (size_t k = 0; k < rest.v.size(); k++, b += 4, s += 4) {
    // the point's own matrix: its bones', by their shares (most have one or two)
    float m[12];
    const float* one = all + 16 * b[0];
    for (int c = 0; c < 4; c++)
      for (int r = 0; r < 3; r++) m[c * 3 + r] = one[c * 4 + r] * s[0];
    for (int j = 1; j < 4; j++) {
      if (s[j] <= 0) continue;
      const float* more = all + 16 * b[j];
      for (int c = 0; c < 4; c++)
        for (int r = 0; r < 3; r++) m[c * 3 + r] += more[c * 4 + r] * s[j];
    }
    const Vertex& from = rest.v[k];
    Vertex& to = posed.v[k];
    to.x = m[0] * from.x + m[3] * from.y + m[6] * from.z + m[9];
    to.y = m[1] * from.x + m[4] * from.y + m[7] * from.z + m[10];
    to.z = m[2] * from.x + m[5] * from.y + m[8] * from.z + m[11];
    const float x = m[0] * from.nx + m[3] * from.ny + m[6] * from.nz, y = m[1] * from.nx + m[4] * from.ny + m[7] * from.nz, z = m[2] * from.nx + m[5] * from.ny + m[8] * from.nz;
    const float l = std::sqrt(x * x + y * y + z * z), i = l > 1e-6f ? 1 / l : 0;
    to.nx = x * i;
    to.ny = y * i;
    to.nz = z * i;
  }
}
