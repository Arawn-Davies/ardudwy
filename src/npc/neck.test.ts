import { test,expect } from "vitest";
import * as T from "three";
import {bodyForm,rim} from "./body";
import {buildHumanFigure} from "./human";
import {dressFigures} from "./avatar";
import {defaultLook} from "./appearance";

test("neck follows jaw",()=>{
 for(const sex of ["Female","Male"] as const){
 const f=buildHumanFigure(4242,true,true);
 dressFigures(defaultLook(sex),f.group);
 const form=bodyForm(sex,"Regular");
 const ring=[...new Set(rim(form.index))].filter(i=>form.skin[i*3+1]>1.45);
 const g=(f.group.getObjectByName("head") as T.Mesh).geometry;
 const p=g.attributes.position;
 const ids=new Set(g.index!.array);
 const d=ring.map(k=>{
 let best=1;
 for(const i of ids) best=Math.min(best,Math.hypot(p.getX(i)-form.skin[k*3],p.getY(i)+1.52-form.skin[k*3+1],p.getZ(i)-form.skin[k*3+2]));
 return best;
 });
 expect(Math.max(...d),sex).toBeLessThan(0.00001);
 for (const i of ring) {
   const headWeight = [0,1,2,3].reduce((sum,j)=>sum+(form.bone[4*i+j]===1?form.share[4*i+j]:0),0);
   expect(headWeight).toBeCloseTo(1,6);
 }
 }
});
