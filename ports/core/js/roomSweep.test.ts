/**
 * Every room in Harlech, against its own building (the baked world: skipped where it isn't baked): each built
 * as you'd go into it, with a ceiling a room's height over its floor, every wall lined up to that ceiling, and
 * nothing of it standing outside its building's walls or above its eaves (where you'd see it from the street).
 */
import { existsSync, readFileSync } from "fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { parseBuildings, roofOf } from "../../../src/world/buildings";
import { buildInterior } from "../../../src/world/interiors";
import { WORLD, bakedFloor } from "./bakedWorld";

const baked = existsSync(WORLD + "buildings.json") && existsSync(WORLD + "pack.json");
const HARLECH = { x: 0, z: 3, r: 1500 }; // (the castle's inner ward, and the town round it)

/** How far (x, z) is outside polygon `pts` (0 inside). */
function outside(pts: number[], x: number, z: number) {
  const n = pts.length / 2;
  let inside = false;
  let d = Infinity;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[i * 2], zi = pts[i * 2 + 1], xj = pts[j * 2], zj = pts[j * 2 + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    const ex = xj - xi, ez = zj - zi, l = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((x - xi) * ex + (z - zi) * ez) / l));
    d = Math.min(d, Math.hypot(x - xi - ex * t, z - zi - ez * t));
  }
  return inside ? 0 : d;
}

describe.skipIf(!baked)("every Harlech room, against its building (the baked world)", { timeout: 60_000 }, () => {
  it("has its ceiling, its walls up to it, and nothing outside its building", () => {
    const ground = bakedFloor();
    const all = parseBuildings(JSON.parse(readFileSync(WORLD + "buildings.json", "utf8")));
    const town = all.filter((b) => b.door && Math.hypot(b.points[0] - HARLECH.x, b.points[1] - HARLECH.z) < HARLECH.r);
    expect(town.length, "Harlech's buildings with doors").toBeGreaterThan(300);
    const faults: string[] = [];
    for (const b of town) {
      const room = buildInterior(b, ground);
      const floor0 = room.userData.plan.floor0 as number;
      const eaves = roofOf(b).eaves;
      const ceiling = room.getObjectByName("ceiling") as THREE.Mesh | undefined;
      const ceilY = ceiling ? (ceiling.geometry.getAttribute("position").getY(0) as number) : -Infinity;
      if (ceilY - floor0 < 2.2) faults.push(`${b.id}: ${(ceilY - floor0).toFixed(2)} m from floor to ceiling`);
      // every wall of the footprint lined to the ceiling
      const walls = (room.getObjectByName("walls") as THREE.Mesh).geometry.getAttribute("position");
      let top = -Infinity;
      for (let k = 0; k < walls.count; k++) top = Math.max(top, walls.getY(k));
      if (top < ceilY - 0.01) faults.push(`${b.id}: walls stop at ${(top - floor0).toFixed(2)} m, under the ceiling`);
      // nothing outside its walls, or above its eaves
      room.updateMatrixWorld(true);
      let worst = 0, high = -Infinity, out = "", up = "";
      const v = new THREE.Vector3();
      room.traverse((o) => {
        const g = (o as THREE.Mesh).geometry;
        if (!g || !(o as THREE.Mesh).isMesh) return;
        const p = g.getAttribute("position");
        for (let k = 0; k < p.count; k++) {
          v.fromBufferAttribute(p, k).applyMatrix4(o.matrixWorld);
          const d = outside(b.points, v.x, v.z);
          if (d > worst) (worst = d), (out = o.name || o.parent?.name || "?");
          if (v.y > high) (high = v.y), (up = o.name || o.parent?.name || "?");
        }
      });
      if (worst > 0.05) faults.push(`${b.id}: the room stands ${worst.toFixed(2)} m outside its walls (${out})`);
      if (high > eaves + 0.05) faults.push(`${b.id}: the room rises ${(high - eaves).toFixed(2)} m above its eaves (${up})`);
    }
    expect(faults.slice(0, 20), `${faults.length} of ${town.length} rooms`).toEqual([]);
  }, 600000);
});
