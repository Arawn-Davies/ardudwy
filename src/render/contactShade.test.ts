import { test, expect } from "vitest";
import * as T from "three";
import { contactShade } from "./contactShade";
import { buildRoadIndex } from "../world/roadIndex";
import { ROAD_LIFT } from "../world/roads";
import { meshShape } from "../shared/port";

test("contact shade follows the rendered carriageway and fades away in flight",()=>{
  const root=new T.Group(), subject=new T.Group();
  const update=contactShade(root,true);
  const roads=buildRoadIndex([{id:"1",kind:"residential",width:6,points:[0,-10,0,10]}],32);
  const mesh=root.children[0] as T.Mesh;
  subject.position.set(0,3,0);
  update(subject,()=>3,true,roads);
  expect(subject.position.y).toBeCloseTo(3+ROAD_LIFT);
  expect(mesh.position.y).toBeCloseTo(3+ROAD_LIFT+.036);
  expect(meshShape(mesh).detailKind).toBe(8);
  subject.position.set(4,3,0);
  update(subject,()=>3,true,roads);
  expect(subject.position.y).toBe(3);
  subject.position.y=10;
  update(subject,()=>3,true,roads);
  expect(mesh.visible).toBe(false);
  expect(subject.position.y).toBe(10);
});
