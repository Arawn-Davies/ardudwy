import * as THREE from "three";
import { expect, test } from "vitest";
import { letGo } from "./letGo";

const strip = () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 0, 0, 10, 0, 0, 0, 0, 10]), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array([0, 1, 2]), 1));
  return g;
};
/** What three.js does once a buffer is the graphics card's (WebGLAttributes.createBuffer). */
const upload = (a: THREE.BufferAttribute) => a.onUploadCallback();

test("a shape's numbers are held until the graphics card has them, and let go then", () => {
  const g = strip();
  letGo(g);
  const { position } = g.attributes as { position: THREE.BufferAttribute };
  expect(position.array.length).toBe(9);
  upload(position);
  upload(g.index!);
  expect(position.array.length).toBe(0);
  expect(g.index!.array.length).toBe(0);
  // (what's still asked of them to draw: how many, and of what)
  expect(position.count).toBe(3);
  expect(g.index!.count).toBe(3);
  expect(g.index!.array.BYTES_PER_ELEMENT).toBe(4);
});

test("where it is was worked out before its points went (what's out of view is still passed over)", () => {
  const g = strip();
  letGo(g);
  upload(g.attributes.position as THREE.BufferAttribute);
  expect(g.boundingSphere!.radius).toBeCloseTo(Math.hypot(5, 5));
});

test("many shapes drawn as one: each one's own place is kept too", () => {
  const batch = new THREE.BatchedMesh(2, 6, 6, new THREE.MeshBasicMaterial());
  const ids = [0, 1].map(() => batch.addInstance(batch.addGeometry(strip())));
  ids.forEach((id, k) => batch.setMatrixAt(id, new THREE.Matrix4().makeTranslation(100 * k, 0, 0)));
  letGo(batch);
  for (const a of [...Object.values(batch.geometry.attributes), batch.geometry.index!]) upload(a as THREE.BufferAttribute);
  expect((batch.geometry.attributes.position as THREE.BufferAttribute).array.length).toBe(0);
  expect(batch.getBoundingSphereAt(0, new THREE.Sphere())!.radius).toBeCloseTo(Math.hypot(5, 5));
  expect(batch.boundingSphere!.radius).toBeGreaterThan(50);
});
