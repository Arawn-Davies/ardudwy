import * as THREE from "three";
import { expect, test } from "vitest";
import { WIDE, piecesByTile, tooWide } from "./pieces";

/** Two 10 m squares 60 km apart in one geometry (as a county's bridges are). */
const apart = () => {
  const at = (x: number) => [x, 0, 0, x, 0, 10, x + 10, 0, 0, x + 10, 0, 0, x, 0, 10, x + 10, 0, 10];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([...at(-30000), ...at(30000)]), 3));
  g.computeVertexNormals();
  return g;
};

test("a mesh too wide for its positions' 16 bits is packed in pieces, each fine enough", () => {
  const g = apart();
  expect(tooWide(g)).toBe(true);
  const pieces = piecesByTile(g, WIDE);
  expect(pieces.length).toBe(2);
  for (const p of pieces) {
    p.computeBoundingBox();
    const b = p.boundingBox!;
    expect(Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 65535).toBeLessThan(0.05); // (the whole's step: 0.92 m)
  }
  expect(pieces.reduce((n, p) => n + p.getAttribute("position").count, 0)).toBe(g.getAttribute("position").count);
});

test("a mesh the size of a tile is packed as it is", () => {
  expect(tooWide(new THREE.PlaneGeometry(256, 256).rotateX(-Math.PI / 2))).toBe(false);
});
