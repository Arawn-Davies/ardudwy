import * as THREE from "three";

export type Building = {
  id: number;
  /** Lowest ground under the footprint, metres. */
  base: number;
  /** Roof height, metres. */
  top: number;
  /** Footprint corners in world coordinates, flattened and not closed. */
  points: number[];
};

export function parseBuildings(json: unknown): Building[] {
  const list = (json as { buildings?: unknown } | null)?.buildings;
  if (!Array.isArray(list)) throw new Error("buildings: expected an object with a buildings array");
  return list.map((b, i) => {
    const path = `buildings[${i}]`;
    if (typeof b !== "object" || b === null) throw new Error(`${path} must be an object`);
    const o = b as Record<string, unknown>;
    for (const key of ["id", "base", "top"] as const) {
      if (typeof o[key] !== "number" || !Number.isFinite(o[key])) {
        throw new Error(`${path}.${key} must be a number`);
      }
    }
    const pts = o.points;
    if (
      !Array.isArray(pts) ||
      pts.length < 6 ||
      pts.length % 2 !== 0 ||
      !pts.every((v) => typeof v === "number" && Number.isFinite(v))
    ) {
      throw new Error(`${path}.points must be an even list of at least six numbers`);
    }
    return { id: o.id as number, base: o.base as number, top: o.top as number, points: pts as number[] };
  });
}

type V = [number, number, number];

function geometry(positions: number[], normals: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(normals), 3));
  g.computeBoundingSphere();
  return g;
}

/**
 * Merged wall and roof geometry for `buildings`, in world coordinates.
 * Walls run from `footing` metres below each building's base to its top;
 * roofs are flat at the top.
 */
export function buildBuildingGeometries(
  buildings: Building[],
  footing: number,
): { walls: THREE.BufferGeometry; roofs: THREE.BufferGeometry } {
  const wallPos: number[] = [];
  const wallNor: number[] = [];
  const roofPos: number[] = [];
  const roofNor: number[] = [];
  const tri = (pos: number[], nor: number[], a: V, b: V, c: V, n: V) => {
    // wind the triangle so its front face is on the side the normal points to
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const facing = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
    if (facing >= 0) pos.push(...a, ...b, ...c);
    else pos.push(...a, ...c, ...b);
    nor.push(...n, ...n, ...n);
  };

  for (const b of buildings) {
    const n = b.points.length / 2;
    const px = (i: number) => b.points[(i % n) * 2];
    const pz = (i: number) => b.points[(i % n) * 2 + 1];
    let area = 0;
    for (let i = 0; i < n; i++) area += px(i) * pz(i + 1) - px(i + 1) * pz(i);
    const sign = area >= 0 ? 1 : -1;
    const lo = b.base - footing;

    for (let i = 0; i < n; i++) {
      const dx = px(i + 1) - px(i);
      const dz = pz(i + 1) - pz(i);
      const len = Math.hypot(dx, dz);
      if (len === 0) continue;
      const normal: V = [(sign * dz) / len, 0, (-sign * dx) / len];
      const a: V = [px(i), lo, pz(i)];
      const c: V = [px(i + 1), b.top, pz(i + 1)];
      tri(wallPos, wallNor, a, [px(i + 1), lo, pz(i + 1)], c, normal);
      tri(wallPos, wallNor, a, c, [px(i), b.top, pz(i)], normal);
    }

    const contour = Array.from({ length: n }, (_, i) => new THREE.Vector2(px(i), pz(i)));
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, [])) {
      tri(
        roofPos,
        roofNor,
        [contour[i].x, b.top, contour[i].y],
        [contour[j].x, b.top, contour[j].y],
        [contour[k].x, b.top, contour[k].y],
        [0, 1, 0],
      );
    }
  }
  return { walls: geometry(wallPos, wallNor), roofs: geometry(roofPos, roofNor) };
}
