import { test, expect } from "vitest";
import { newAircraft, stepAircraft } from "./flight";
import { instruments } from "./instruments";
import { birdStrike } from "./birds";

const flat = () => 0;
const input = {pitch:0,yaw:0,roll:0,throttle:1};
const prior = {x:0,y:80,z:20};
const bird = {x:0,y:80,z:0};
test("the HUD shows knots, feet, heading, climb and attitude", () => {
  const a = newAircraft(0,100,0,flat,-Math.PI/2);
  Object.assign(a,{speed:100,climb:5,pitch:.2,roll:-.4});
  expect(instruments(a)).toMatchObject({speed:"194 KT",altitude:"328 FT",heading:"HDG 090",climb:"+980 FPM",pitch:.2,roll:-.4});
});
test("a bird can miss, strike harmlessly or take out a fighter's engine without blocking its glide", () => {
  const a = newAircraft(0,80,-20,flat,0,"fighter");
  Object.assign(a,{grounded:false,speed:120,throttle:1});
  expect(birdStrike(a,prior,{...bird,y:85},()=>0)).toBeUndefined();
  expect(birdStrike(a,prior,bird,()=>1)).toBe("Bird strike");
  expect(birdStrike(a,prior,bird,()=>0)).toBe("Engine failure");
  stepAircraft(a,input,.1,flat);
  expect(a.speed).toBeLessThan(120);
  expect(a.z).toBeLessThan(-20);
  expect(instruments(a).status).toContain("ENG 0/1");
});
test("twin jets keep half thrust after one failure and indestructible aircraft keep both engines", () => {
  const a = newAircraft(0,80,-20,flat,0,"twinjet");
  Object.assign(a,{grounded:false,speed:100,throttle:1});
  const b = {...a,unbreakable:true};
  for (const plane of [a,b]) {
    birdStrike(plane,prior,{...bird,x:5.8},()=>0);
    stepAircraft(plane,input,.1,flat);
  }
  expect(a.speed).toBeGreaterThan(100);
  expect(a.speed).toBeLessThan(b.speed);
  expect(instruments(a).status).toContain("ENG 1/2");
  expect(b.failed).toBeUndefined();
});

test("gear stays visible alongside flight warnings", () => {
  const plane = newAircraft(0, 80, 0, flat, 0, "fighter");
  expect(instruments(plane).gear).toContain("GEAR DN");
  const display = instruments({ ...plane, stalled: true, gearUp: true });
  expect(display.gear).toContain("GEAR UP");
  expect(display.status).toContain("STALL");
  expect(instruments({ ...plane, kind: "light" }).gear).toBe("FIXED GEAR");
});
