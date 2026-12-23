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
