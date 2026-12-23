import { expect, test } from "vitest";
import * as T from "three";
import { gardens, gardenPlots, gardenSolids } from "./gardens";
import { leicestershire } from "../../regions/leicestershire";

const rows=leicestershire.gardens!;
test("garden boundaries leave a central gate and follow the wall normal",()=>{
  expect(rows.filter(r=>r.depth>21).length).toBeGreaterThan(100);
  for(const row of rows) {
    const {at,gate}=gardenPlots(row);
    const [x,z]=at(0,row.depth);
    expect(Math.hypot(x-row.x,z-row.z)).toBeCloseTo(row.depth,3);
    expect(row.width-2*gate).toBeGreaterThan(1);
  }
  expect(gardenSolids(rows.slice(0,2))).toHaveLength(8);
});

test("nearby gardens stream one mesh per block and unload together",()=>{
  const scene=new T.Scene();
  const update=gardens(scene,rows,()=>76);
  update(-666,9574);
  expect(scene.children).toHaveLength(1);
  const mesh=scene.children[0] as T.Mesh;
  expect(mesh.geometry.attributes.position.array.every(Number.isFinite)).toBe(true);
  update(0,0);
  expect(scene.children).toHaveLength(0);
});

test("a garden waits for the ground under it", () => {
  const scene = new T.Scene();
  let inYet = false;
  const update = gardens(scene, rows, () => 76, () => inYet);
  update(-666, 9574);
  expect(scene.children).toHaveLength(0);
  inYet = true;
  update(-666, 9574);
  expect(scene.children).toHaveLength(1);
});
