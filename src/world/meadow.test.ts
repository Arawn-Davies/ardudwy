import * as THREE from "three";
import { expect, test } from "vitest";
import { meadow } from "./meadow";

const tufts = (scene: THREE.Scene) => scene.children.filter((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh && o.visible);
const count = (scene: THREE.Scene) => tufts(scene).reduce((n, m) => n + m.count, 0);
const flat = { groundHeight: () => 5, coverAt: () => "grass", layersVersion: () => 0 };
const grow = (step: (eye: THREE.Vector3, on: boolean) => void, eye: THREE.Vector3, on = true) => { for (let i = 0; i < 20; i++) step(eye, on); };

test("ERYRI's ground cover grows round you on grass, a few patches a frame, and none when it's off", () => {
  const scene = new THREE.Scene();
  const step = meadow(scene, flat, () => false);
  step(new THREE.Vector3(0, 8, 0), true);
  const first = count(scene);
  expect(first).toBeGreaterThan(0);
  grow(step, new THREE.Vector3(0, 8, 0));
  expect(count(scene)).toBeGreaterThan(first); // (the rest of the ring, three patches a frame)
  step(new THREE.Vector3(0, 8, 0), false);
  expect(count(scene)).toBe(0);
});

test("none flying high, on bare ground, on a road or a building, or on a steep slope", () => {
  const high = new THREE.Scene();
  grow(meadow(high, flat, () => false), new THREE.Vector3(0, 80, 0));
  expect(count(high)).toBe(0);
  const bare = new THREE.Scene();
  grow(meadow(bare, { ...flat, coverAt: () => "rock" }, () => false), new THREE.Vector3(0, 8, 0));
  expect(count(bare)).toBe(0);
  const paved = new THREE.Scene();
  grow(meadow(paved, flat, () => true), new THREE.Vector3(0, 8, 0));
  expect(count(paved)).toBe(0);
  const steep = new THREE.Scene();
  grow(meadow(steep, { ...flat, groundHeight: (x: number) => 5 + x }, () => false), new THREE.Vector3(0, 8, 0));
  expect(count(steep)).toBe(0);
});

test("the patches are kept and reused as you move, not made anew", () => {
  const scene = new THREE.Scene();
  const step = meadow(scene, flat, () => false);
  grow(step, new THREE.Vector3(0, 8, 0));
  const made = scene.children.length;
  grow(step, new THREE.Vector3(200, 8, 0));
  grow(step, new THREE.Vector3(0, 8, 0));
  expect(scene.children.length).toBe(made);
});

test("dense ground cover grows more than standard (Video Settings: Ground cover)", () => {
  const standard = new THREE.Scene(), dense = new THREE.Scene();
  grow(meadow(standard, flat, () => false), new THREE.Vector3(0, 8, 0));
  grow(meadow(dense, flat, () => false, 1.7), new THREE.Vector3(0, 8, 0));
  expect(count(dense)).toBeGreaterThan(count(standard) * 1.5);
});

test("native meadow at minimum distance uses nine reusable cells, one new cell per frame", () => {
  const group = new THREE.Group();
  const update = meadow(group, flat, () => false, 0.48, true);
  const step = (eye: THREE.Vector3,on:boolean) => update(eye,on,0.5);
  const eye = new THREE.Vector3(0, 7, 0);
  step(eye,true);
  expect(group.children.length).toBe(2);
  grow(step,eye);
  expect(group.children.length).toBe(18);
  grow(step,eye.set(100,7,0));
  expect(group.children.length).toBe(18);
  expect(group.children.every(c => c.userData.still)).toBe(true);
});

test.each([true,false])("render distance changes scenery while stationary (native %s)", compact => {
  const scene = new THREE.Scene(), eye = new THREE.Vector3(4,6,4);
  const step = meadow(scene,flat,()=>false,0.48,compact);
  function extent(distance:number) {
    for(let i=0;i<90;i++) step(eye,true,distance);
    const m=new THREE.Matrix4();
    return Math.max(...tufts(scene).map(mesh=>{
      mesh.getMatrixAt(0,m);
      return Math.hypot(m.elements[12]-eye.x,m.elements[14]-eye.z);
    }));
  }
  const low=extent(0.5), normal=extent(1), high=extent(1.5);
  expect(normal).toBeGreaterThan(low);
  expect(high).toBeGreaterThan(normal);
  expect(high).toBeGreaterThan(32);
  const allocated=scene.children.length;
  expect(extent(0.5)).toBe(low);
  expect(extent(1.5)).toBe(high);
  expect(scene.children.length).toBe(allocated);
});
