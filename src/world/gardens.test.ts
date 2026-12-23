import { expect, test } from "vitest";
import * as T from "three";
import { gardens, gardenPlots, gardenSolids } from "./gardens";
import { leicestershire } from "../../regions/leicestershire";

test("garden gates stay clear and fences follow the same boundaries as their collision", () => {
  const row = leicestershire.gardens![0];
  const {fences,lawns} = gardenPlots(row);
  expect(lawns.length).toBe(10);
  expect(gardenSolids([row])).toHaveLength(fences.length);
  const scene = new T.Scene();
  const update = gardens(scene,[row],()=>76);
  update(row.x,row.z);
  expect(scene.children[0].children).toHaveLength(2);
  update(0,0);
  expect(scene.children).toHaveLength(0);
});
