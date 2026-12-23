import { expect, test } from "vitest";
import { Raycaster, Vector3 } from "three";
import { suspensionBridge } from "./suspensionBridge";
import { gogleddCymru } from "../../regions/gogledd-cymru";

test("the suspension towers follow the mapped lane heights and leave both lanes clear", () => {
  const span = gogleddCymru.suspensionSpans![0];
  const [x, z] = span.from;
  const along = new Vector3(span.to[0] - x, 0, span.to[1] - z).normalize();
  const across = new Vector3(along.z, 0, -along.x);
  const bridge = suspensionBridge(span, (px, pz) => {
    const delta = new Vector3(px - x, 0, pz - z);
    if (Math.abs(delta.dot(across)) < 1) return -4;
    return delta.dot(along) < 10 ? 3 : 7;
  });
  bridge.updateMatrixWorld();
  for (const [i, [px, pz]] of [span.from, span.to].entries()) {
    const base = new Vector3(px, i ? 7 : 3, pz);
    for (const offset of [-3.8, -1, 1, 3.8]) {
      const origin = base.clone().addScaledVector(across, offset).addScaledVector(along, -6);
      origin.y += 4.5;
      expect(new Raycaster(origin, along, 0, 12).intersectObject(bridge)).toHaveLength(0);
      origin.y += 2.8;
      expect(new Raycaster(origin, along, 0, 12).intersectObject(bridge).length).toBeGreaterThan(0);
    }
  }
});

test("one indexed mesh with a bounded triangle count and complete vertex colours", () => {
  const mesh = suspensionBridge(gogleddCymru.suspensionSpans![0], () => 3);
  expect(mesh.geometry.index!.count / 3).toBeLessThan(3500);
  const pos = mesh.geometry.getAttribute("position");
  expect(mesh.geometry.getAttribute("color").count).toBe(pos.count);
  expect(pos.array.every(Number.isFinite)).toBe(true);
  expect(mesh.geometry.getAttribute("normal").array.every(Number.isFinite)).toBe(true);
});
