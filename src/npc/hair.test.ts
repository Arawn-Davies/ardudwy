import { expect, test } from "vitest";
import * as T from "three";
import { defaults, hairDyes } from "./appearance";
import { dressFigures } from "./avatar";
import { buildHumanFigure } from "./human";

test.each(["Swept","Crop"] as const)("%s covers the crown and back of the head", hair => {
  const { group } = buildHumanFigure(4242,true,true);
  dressFigures({...defaults,hair},group);
  const head = group.getObjectByName("head") as T.Mesh;
  const rgb = head.geometry.attributes.color;
  const dye = new T.Color(hairDyes[defaults.dye]);
  const ray = new T.Raycaster();
  const centre = new T.Vector3(0,0.186,-0.031);
  let exposed = 0;
  for (let az=-80;az<=80;az+=5) for(let el=0;el<=90;el+=5) {
    const dir = new T.Vector3().setFromSphericalCoords(1,(90-el)*Math.PI/180,az*Math.PI/180);
    ray.set(centre.clone().add(dir),dir.negate());
    const hit = ray.intersectObject(head,false)[0];
    if (!hit || rgb.getX(hit.face!.a) > dye.r*1.3) exposed++;
  }
  expect(exposed).toBe(0);
});
