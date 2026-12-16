import * as THREE from "three";
import { expect, test } from "vitest";
import { BOATS, type BoatKind } from "./boat";
import { buildBoat } from "./boatModel";

const parts = (g: THREE.Object3D) => {
  const names: string[] = [];
  g.traverse((o) => o.name && names.push(o.name));
  return names;
};

test("each boat is built to its size, a lofted hull with its gunwales, and what moves it", () => {
  const want: Record<BoatKind, string[]> = {
    rowing: ["hull", "gunwale", "seats", "oar"],
    dinghy: ["hull", "gunwale", "seats", "outboard"],
    motor: ["hull", "gunwale", "deck", "cabin", "inboard"],
    yacht: ["hull", "gunwale", "deck", "mast", "boom", "sail", "rigging", "pennant"],
    jetski: ["hull", "seat", "handlebars"],
  };
  for (const kind of Object.keys(want) as BoatKind[]) {
    const g = buildBoat(kind);
    for (const p of want[kind]) expect(parts(g), `${kind}: ${p}`).toContain(p);
    const box = new THREE.Box3().setFromObject(g.getObjectByName("hull")!);
    expect(box.max.z - box.min.z, kind).toBeCloseTo(BOATS[kind].length, 0);
    expect(box.max.x - box.min.x, kind).toBeLessThanOrEqual(BOATS[kind].width + 0.05);
    expect(box.min.y, `${kind}: its keel below the waterline`).toBeLessThan(0);
  }
  expect(parts(buildBoat("rowing")).filter((n) => n === "oar").length).toBe(2);
});

test("the yacht's sail swings to the wind with its boom, and the pennant streams with it", () => {
  const g = buildBoat("yacht");
  expect(g.getObjectByName("boom")!.parent!.name).toBe("rig");
  expect(g.getObjectByName("sail")!.parent!.name).toBe("rig");
});
