import { expect, test } from "vitest";
import { createWalkSteering } from "./walkSteering";

test("steering follows press duration without snapping or capping the angle",()=>{
  const turn = (fps:number, seconds:number, side=1, forward=0) => {
    const steer = createWalkSteering();
    let yaw=0;
    for(let i=0;i<fps*seconds;i++) {
      const step=steer(side,side,forward,1/fps);
      yaw+=step.yaw;
      expect(Math.hypot(step.right,step.forward)).toBeCloseTo(1);
    }
    expect(steer(0,0,0,1/fps).yaw).toBe(0);
    return yaw;
  };
  expect(turn(30,1)).toBeCloseTo(turn(60,1),9);
  expect(turn(60,2)).toBeLessThan(-Math.PI/2);
  expect(turn(60,1,-1)).toBeCloseTo(-turn(60,1));
  expect(turn(60,1,1,1)).toBeGreaterThan(turn(60,1));
  expect(turn(60,1,1,-1)).toBeCloseTo(-turn(60,1,1,1));
});

test("aiming or releasing cancels the steering ramp",()=>{
  const steer=createWalkSteering();
  const tap=steer(1,1,0,0.1);
  steer(1,1,0,1);
  expect(steer(0,1,0,0.1)).toEqual({yaw:0,right:1,forward:0});
  expect(steer(1,1,0,0.1)).toEqual(tap);
});
