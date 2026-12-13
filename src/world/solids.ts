/**
 * Solid outlines for the small things in the world, for the same collision
 * check as the buildings: a fence, wall or hedge as thin strips along each
 * stretch, a lamppost or a tree trunk as a small square.
 */

/**
 * Each stretch of `points` as a strip `half` metres either side; stretches `skip` rejects (given the
 * stretch's middle, then its two ends) are left out.
 */
export function lineSolids(
  points: number[],
  half: number,
  skip: (mx: number, mz: number, ax: number, az: number, bx: number, bz: number) => boolean = () => false,
): number[][] {
  const out: number[][] = [];
  for (let i = 0; i + 3 < points.length; i += 2) {
    const ax = points[i], az = points[i + 1], bx = points[i + 2], bz = points[i + 3];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.05 || skip((ax + bx) / 2, (az + bz) / 2, ax, az, bx, bz)) continue;
    const nx = (-(bz - az) / len) * half;
    const nz = ((bx - ax) / len) * half;
    out.push([ax + nx, az + nz, bx + nx, bz + nz, bx - nx, bz - nz, ax - nx, az - nz]);
  }
  return out;
}

/** A square `half` metres either side of (x, z). */
export function postSolid(x: number, z: number, half: number): number[] {
  return [x - half, z - half, x + half, z - half, x + half, z + half, x - half, z + half];
}
