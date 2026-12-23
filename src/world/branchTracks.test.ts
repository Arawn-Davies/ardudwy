import { expect, test } from "vitest";
import * as T from "three";
import { branchTracks } from "./branchTracks";

test("track outside the timetable loads near the camera and retires after a jump", () => {
  const scene = new T.Scene();
  const update = branchTracks(scene,{branches:[[0,0,0,100],[1000,0,1000,100]]},()=>5);
  update(0,0);
  const near = scene.children[0];
  expect(near.children).toHaveLength(3);
  update(0,1);
  expect(scene.children[0] === near).toBe(true);
  update(1000,0);
  expect(near.parent).toBeNull();
  expect(scene.children).toHaveLength(1);
});

test("track waits for the ground under it, and is laid once that's in, without your moving", () => {
  const scene = new T.Scene();
  let inYet = false;
  const update = branchTracks(scene, { branches: [[0, 0, 0, 100]] }, () => (inYet ? 5 : 0), () => inYet);
  update(0, 0);
  update(0, 0);
  expect(scene.children).toHaveLength(0);
  inYet = true;
  update(0, 0);
  expect(scene.children).toHaveLength(1);
});
