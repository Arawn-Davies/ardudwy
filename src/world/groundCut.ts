import * as THREE from "three";

/**
 * The box of a room the ground mustn't show in (indoors: a hill behind a house on a steep plot rises above its floor,
 * as its back wall holds it back, and was drawn up through the room). Oriented on the footprint's longest wall, a
 * little inside its walls (`inset`), from its floor up.
 */
export type CutBox = { cx: number; cz: number; ux: number; uz: number; hu: number; hv: number; floor: number };

export function cutBox(points: number[], floor: number, inset = 0.05): CutBox {
  // the longest wall's direction
  let ux = 1, uz = 0, best = -1;
  const n = points.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const dx = points[j * 2] - points[i * 2], dz = points[j * 2 + 1] - points[i * 2 + 1];
    const len = Math.hypot(dx, dz);
    if (len > best) (best = len), (ux = dx / len), (uz = dz / len);
  }
  // the footprint's extent along it and across it
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = points[i * 2], z = points[i * 2 + 1];
    const u = x * ux + z * uz, v = -x * uz + z * ux;
    (u0 = Math.min(u0, u)), (u1 = Math.max(u1, u)), (v0 = Math.min(v0, v)), (v1 = Math.max(v1, v));
  }
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
  return { cx: cu * ux - cv * uz, cz: cu * uz + cv * ux, ux, uz, hu: Math.max(0, (u1 - u0) / 2 - inset), hv: Math.max(0, (v1 - v0) / 2 - inset), floor };
}

/** The box as five planes whose inside (with clipIntersection: what's behind all of them) is cut: its four walls,
 * each facing out, and its floor, facing down. */
export function cutPlanes(b: CutBox): THREE.Plane[] {
  const vx = -b.uz, vz = b.ux;
  const wall = (nx: number, nz: number, h: number) => new THREE.Plane(new THREE.Vector3(nx, 0, nz), -(nx * b.cx + nz * b.cz) - h);
  return [wall(b.ux, b.uz, b.hu), wall(-b.ux, -b.uz, b.hu), wall(vx, vz, b.hv), wall(-vx, -vz, b.hv), new THREE.Plane(new THREE.Vector3(0, -1, 0), b.floor)];
}
