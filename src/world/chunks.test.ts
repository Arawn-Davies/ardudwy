import * as THREE from "three";
import { expect, test } from "vitest";
import { groupByChunk, updateVisibility } from "./chunks";

test("items are grouped by the 256 m chunk their point falls in", () => {
  const items = [{ x: 10, z: 10 }, { x: 300, z: 10 }, { x: -1, z: -1 }, { x: 200, z: 255 }];
  const groups = groupByChunk(items, (i) => i, 256);
  expect([...groups.keys()].sort()).toEqual(["-1_-1", "0_0", "1_0"]);
  expect(groups.get("0_0")).toEqual([items[0], items[3]]);
});

test("groups keep the order the items came in", () => {
  const items = [{ x: 5, z: 5, n: 2 }, { x: 6, z: 6, n: 1 }];
  expect(groupByChunk(items, (i) => i, 256).get("0_0")!.map((i) => i.n)).toEqual([2, 1]);
});

test("chunks beyond their range are hidden and nearer ones shown", () => {
  const near = new THREE.Object3D();
  const far = new THREE.Object3D();
  const always = new THREE.Object3D();
  const chunks = [
    { object: near, x: 100, z: 0, range: 500 },
    { object: far, x: 2000, z: 0, range: 500 },
    { object: always, x: 9000, z: 9000, range: Infinity },
  ];
  updateVisibility(chunks, 0, 0);
  expect([near.visible, far.visible, always.visible]).toEqual([true, false, true]);
  updateVisibility(chunks, 1900, 0);
  expect([near.visible, far.visible]).toEqual([false, true]);
});
