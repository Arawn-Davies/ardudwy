import * as THREE from "three";
import { expect, test } from "vitest";
import { buildVegetationMesh, decodePlants } from "./vegetation";

const bytes = (v: number[]) => new Float32Array(v).buffer;

test("decodePlants reads x, z, height triples", () =>
  expect(Array.from(decodePlants(bytes([1, 2, 3, 4, 5, 6])))).toEqual([1, 2, 3, 4, 5, 6]));
test("decodePlants reads little-endian bytes", () => {
  const buf = new Uint8Array([0, 0, 128, 63, 0, 0, 0, 64, 0, 0, 64, 64]).buffer; // 1, 2, 3
  expect(Array.from(decodePlants(buf))).toEqual([1, 2, 3]);
});
test("decodePlants rejects a file that is not whole triples", () =>
  expect(() => decodePlants(new ArrayBuffer(16))).toThrow(/multiple of 12 bytes, got 16/));

test("each plant stands on the ground at its position, scaled to its height", () => {
  const mesh = buildVegetationMesh(new Float32Array([10, 20, 12, -5, 7, 3]), (x, z) => x + z, "tree");
  expect(mesh.count).toBe(2);
  const m = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  mesh.getMatrixAt(0, m);
  m.decompose(pos, quat, scale);
  expect(pos.toArray()).toEqual([10, 30, 20]);
  expect(scale.y).toBeCloseTo(12);
  mesh.getMatrixAt(1, m);
  m.decompose(pos, quat, scale);
  expect(pos.toArray()).toEqual([-5, 2, 7]);
  expect(scale.y).toBeCloseTo(3);
});

test("the plant shape is one unit tall with its foot on the ground", () => {
  const mesh = buildVegetationMesh(new Float32Array([0, 0, 1]), () => 0, "bush");
  mesh.geometry.computeBoundingBox();
  const b = mesh.geometry.boundingBox!;
  expect(b.min.y).toBeCloseTo(0);
  expect(b.max.y).toBeCloseTo(1);
});

test("bushes are wider for their height than trees", () => {
  const scaleOf = (kind: "tree" | "bush") => {
    const mesh = buildVegetationMesh(new Float32Array([0, 0, 2]), () => 0, kind);
    const m = new THREE.Matrix4();
    const s = new THREE.Vector3();
    mesh.getMatrixAt(0, m);
    m.decompose(new THREE.Vector3(), new THREE.Quaternion(), s);
    return s.x / s.y;
  };
  expect(scaleOf("bush")).toBeGreaterThan(scaleOf("tree"));
});

test("no plants gives an empty mesh", () =>
  expect(buildVegetationMesh(new Float32Array([]), () => 0, "tree").count).toBe(0));

test("tree crowns are slender: no wider than half their height", () => {
  const mesh = buildVegetationMesh(new Float32Array([0, 0, 10, 5, 5, 10, 9, 9, 10]), () => 0, "tree");
  const m = new THREE.Matrix4();
  const s = new THREE.Vector3();
  for (let i = 0; i < 3; i++) {
    mesh.getMatrixAt(i, m);
    m.decompose(new THREE.Vector3(), new THREE.Quaternion(), s);
    expect(s.x / s.y).toBeLessThanOrEqual(0.5);
  }
});
