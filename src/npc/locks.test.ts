import { bodyForm } from "./body";
import { buildHumanFigure } from "./human";
import { dressFigures, driverDetail } from "./avatar";
import { defaults, choices, appearanceFrom } from "./appearance";

import * as T from "three";
import { expect, test } from "vitest";
import { locks } from "./locks";

test.each(["Long","Bob"] as const)("%s covers both temples from the front", style => {
  const hair = new T.Mesh(locks(style,0x562211,true),new T.MeshBasicMaterial());
  const ray = new T.Raycaster();
  for (const side of [-1,1]) for (const y of [0.103,0.119,0.134,0.148,0.158]) {
    const gaps = [];
    for (let mm=75;mm<=92;mm+=2) {
      ray.set(new T.Vector3(side*mm/1000,y,-0.4),new T.Vector3(0,0,1));
      if (!ray.intersectObject(hair).some(hit=>hit.point.z<0.012)) gaps.push(mm);
    }
    expect(gaps,side+" at "+y).toEqual([]);
  }
});

test("the forehead meets the hairline in both three-quarter views", () => {
  const figure = buildHumanFigure(4242,true,true);
  dressFigures({...defaults,sex:"Female",face:"Round",hair:"Long"},figure.group);
  const head = figure.group.getObjectByName("head")!;
  head.removeFromParent();
  const ray = new T.Raycaster();
  const gaps: string[] = [];
  for (const yaw of [-0.42,0.42,-0.68,0.68]) {
    head.rotation.y = yaw;
    head.updateMatrixWorld(true);
    for (const y of [0.165,0.176,0.187]) {
      // Scan from the face towards the far temple. Once outside the
      // silhouette a ray should never hit the hair again on this row.
      let outside = false;
      for (let mm=50;mm<=116;mm+=2) {
        ray.set(new T.Vector3(-Math.sign(yaw)*mm/1000,y,-0.4),new T.Vector3(0,0,1));
        if (!ray.intersectObject(head,true).length) outside = true;
        else if (outside) { gaps.push([yaw,y,mm].join("/")); break; }
      }
    }
  }
  expect(gaps).toEqual([]);
});

test("turning the head leaves the loose lengths outside the chest and back", () => {
  const figure = buildHumanFigure(4242,true,true);
  dressFigures({...defaults,sex:"Female",hair:"Long",build:"Regular"},figure.group);
  const hair = figure.group.getObjectByName("lengths") as T.SkinnedMesh;
  const [torso,head] = figure.group.userData.joints as T.Object3D[];
  const form = bodyForm("Female","Regular");
  const v = new T.Vector3();
  const attr = hair.geometry.attributes.position;
  for (const yaw of [-0.92,0,0.92]) {
    head.rotation.y = yaw;
    for (let i=0;i<30;i++) figure.group.userData.advanceHair(1/60,0.044,0.06);
    figure.group.userData.drape();
    const relative = torso.matrix.clone().invert().multiply(head.matrix);
    let clearance = Infinity, count = 0;
    for (let i=0;i<attr.count;i++) {
      if (attr.getY(i)>-0.015) continue;
      hair.getVertexPosition(i,v).applyMatrix4(relative);
      const [,front,back] = form.girth(v.y);
      clearance = Math.min(clearance,attr.getZ(i)<0 ? front-v.z : v.z-back);
      count++;
    }
    expect(count).toBeGreaterThan(200);
    expect(clearance).toBeGreaterThan(0);
  }
});

test.each(["Long","Bob","Ponytail","Plait"] as const)("%s follows a head turn and settles after release",hair=>{
  const f=buildHumanFigure(4242,true,true);
  dressFigures({...defaults,sex:"Female",hair},f.group);
  const mesh=f.group.getObjectByName("lengths") as T.SkinnedMesh;
  const head=f.group.userData.joints[1] as T.Object3D;
  const tip=()=>head.matrix.clone().multiply(mesh.skeleton.bones[11].matrixWorld).elements[12];
  const tick=()=>{
    f.group.userData.bend();
    f.group.userData.advanceHair(1/60,0,0);
  };
  tick();
  head.rotation.y=0.65;
  tick();
  const first=tip();
  for(let i=0;i<12;i++) tick();
  expect(Math.abs(tip()-first)).toBeGreaterThan(0.003);
  for(let i=0;i<180;i++) tick();
  const settled=tip();
  tick();
  expect(tip()).toBeCloseTo(settled,5);
});

test("all haircuts survive customisation and have a seated version", () => {
  const f=buildHumanFigure(4242,true,true);
  for (const hair of choices.hair) {
    const a=appearanceFrom({...defaults,sex:"Female",hair});
    expect(a.hair).toBe(hair);
    dressFigures(a,f.group);
    const detail=driverDetail(f.group,a);
    detail(true);
    const cabin=f.group.getObjectByName("cabinHead") as T.Mesh;
    expect(cabin.geometry.attributes.position.array.every(Number.isFinite),hair).toBe(true);
    expect(cabin.geometry.index!.count/3,hair).toBeLessThan(8000);
    detail(false);
  }
},30000);
