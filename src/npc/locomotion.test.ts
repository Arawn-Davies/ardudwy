import { expect, test } from "vitest";
import { buildHumanFigure } from "./human";
import { createLocomotion } from "./locomotion";
import { dressFigures } from "./avatar";
import { defaults } from "./appearance";
import * as T from "three";

test.each([30,60])("walking keeps a planted shoe level then eases to idle at %i fps",fps=>{
  const f = buildHumanFigure(1,true,true);
  const move = createLocomotion(f);
  dressFigures(defaults,f.group);
  const ankle = f.group.getObjectByName("leftAnkle")!;
  const pos = () => ankle.getWorldPosition(new T.Vector3());
  const step = (speed:number) => {
    f.group.position.z -= speed/fps;
    move(0,-speed/fps,1/fps,0);
  };
  let planted = 0;
  for (let i=0;i<fps*3;i++) {
    const before=pos();
    step(2.5);
    const after=pos();
    if (i>fps && Math.abs(after.y-0.1)<0.0001 && Math.abs(before.y-0.1)<0.0001) {
      expect(after.z).toBeCloseTo(before.z,3);
      expect(ankle.getWorldQuaternion(new T.Quaternion()).angleTo(new T.Quaternion())).toBeLessThan(0.001);
      planted++;
    }
  }
  expect(planted).toBeGreaterThan(fps/2);
  for(let i=0;i<fps;i++) step(0);
  expect(pos().y).toBeCloseTo(0.1);
  expect(f.group.getObjectByName("leftShin")!.parent!.rotation.x).toBeCloseTo(0);
});

test.each([30,60])("S turns towards the camera, aim restores strafing and W turns back at %i fps",fps=>{
  const f=buildHumanFigure(1,true,true);
  dressFigures(defaults,f.group);
  const move=createLocomotion(f);
  const view=0.73;
  const step=(speed:number, aim=false)=>move(Math.sin(view)*speed/fps,Math.cos(view)*speed/fps,1/fps,0,aim,view);
  step(2.5);
  expect(Math.abs(f.group.rotation.y-view)).toBeLessThan(0.4);
  for(let i=0;i<fps;i++) step(2.5);
  expect(Math.cos(f.group.rotation.y-view)).toBeCloseTo(-1);
  step(0);
  expect(Math.cos(f.group.rotation.y-view)).toBeCloseTo(-1);
  for(let i=0;i<fps;i++) step(-2.5);
  expect(Math.cos(f.group.rotation.y-view)).toBeCloseTo(1);
  for(let i=0;i<fps;i++) step(2.5,true);
  expect(f.group.rotation.y).toBeCloseTo(view);
});

test("arms alternate, elbows pump more at speed and reset when seated",()=>{
  const f=buildHumanFigure(1,true,true);
  const move=createLocomotion(f);
  dressFigures(defaults,f.group);
  const left=f.group.getObjectByName("leftElbow")!;
  const right=f.group.getObjectByName("rightElbow")!;
  for(const speed of [2.5,6]){
    let min=Infinity,max=-Infinity;
    for(let i=0;i<120;i++){
      move(0,-speed/60,1/60,0);
      if(i<60) continue;
      const swing=left.parent!.rotation.x-right.parent!.rotation.x;
      min=Math.min(min,swing); max=Math.max(max,swing);
      expect(left.rotation.x).toBeGreaterThan(speed>5?0.75:0.1);
    }
    expect(min).toBeLessThan(-0.5);
    expect(max).toBeGreaterThan(0.5);
  }
  f.seat();
  expect(left.rotation.x).toBe(0);
});

test("looking round stood still doesn't turn you; setting off, you turn to where the view points", () => {
  const figure = buildHumanFigure(4242, true, true), move = createLocomotion(figure);
  move(0, 0, 1 / 60, 0, false, 0);
  for (let i = 1; i <= 60; i++) move(0, 0, 1 / 60, 0, false, i / 30);
  expect(figure.group.rotation.y).toBeCloseTo(0);
  for (let i = 0; i < 30; i++) move((-Math.sin(2) * 2.5) / 60, (-Math.cos(2) * 2.5) / 60, 1 / 60, 0, false, 2);
  expect(figure.group.rotation.y).toBeCloseTo(2, 1);
});
