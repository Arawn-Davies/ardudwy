import * as THREE from "three";
import { expect, test } from "vitest";
import { recentred } from "./recentre";

const FAR = { x: 98000, z: -71000 }; // a chunk 120 km from the origin

test("a chunk built in world coordinates is drawn where it was, its own numbers small", () => {
  const g = new THREE.BoxGeometry(4, 4, 4).translate(FAR.x + 3, 10, FAR.z - 2);
  const shared = new THREE.BoxGeometry(1, 1, 1); // (an instanced shape: shared, left as it is)
  const trees = new THREE.InstancedMesh(shared, new THREE.MeshBasicMaterial(), 2);
  trees.setMatrixAt(0, new THREE.Matrix4().makeTranslation(FAR.x + 10, 5, FAR.z + 10));
  trees.setMatrixAt(1, new THREE.Matrix4().makeTranslation(FAR.x - 20, 7, FAR.z - 5));
  const build = () => {
    const group = new THREE.Group();
    group.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial()), trees);
    return group;
  };
  const o = recentred(build, FAR.x, FAR.z)();
  o.updateMatrixWorld(true);
  const [box, inst] = o.children as [THREE.Mesh, THREE.InstancedMesh];
  // its vertices small, the chunk placed at its centre
  box.geometry.computeBoundingBox();
  expect(Math.abs(box.geometry.boundingBox!.min.x)).toBeLessThan(10);
  // and in the world exactly where they were
  const v = new THREE.Vector3().fromBufferAttribute(box.geometry.getAttribute("position") as THREE.BufferAttribute, 0).applyMatrix4(box.matrixWorld);
  const w = new THREE.Vector3().fromBufferAttribute(g.getAttribute("position") as THREE.BufferAttribute, 0);
  expect(v.distanceTo(new THREE.Vector3(w.x + FAR.x, w.y, w.z + FAR.z))).toBeLessThan(1e-6);
  const m = new THREE.Matrix4();
  inst.getMatrixAt(0, m);
  const p = new THREE.Vector3().setFromMatrixPosition(m.premultiply(inst.matrixWorld));
  expect(p.distanceTo(new THREE.Vector3(FAR.x + 10, 5, FAR.z + 10))).toBeLessThan(1e-6);
  inst.getMatrixAt(0, m);
  expect(Math.abs(new THREE.Vector3().setFromMatrixPosition(m).x)).toBeLessThan(30); // (its own numbers small)
  expect(shared.getAttribute("position").getX(0)).toBe(new THREE.BoxGeometry(1, 1, 1).getAttribute("position").getX(0)); // the shared shape untouched
});

test("a geometry two chunks share is copied for the second, not moved twice", () => {
  const g = new THREE.BoxGeometry(1, 1, 1).translate(5000, 0, 5000);
  const mk = () => {
    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial()));
    return grp;
  };
  const a = recentred(mk, 5000, 5000)();
  const b = recentred(mk, 4000, 4000)();
  for (const o of [a, b]) {
    o.updateMatrixWorld(true);
    const mesh = o.children[0] as THREE.Mesh;
    const v = new THREE.Vector3().fromBufferAttribute(mesh.geometry.getAttribute("position") as THREE.BufferAttribute, 0).applyMatrix4(mesh.matrixWorld);
    expect(v.x).toBeCloseTo(5000.5, 6);
  }
});
