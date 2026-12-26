import { test, expect } from "vitest";
import { buildObstacleIndex, insideAny } from "./obstacles";
import { treeDamage } from "./treeDamage";
import { newCar } from "../player/car";
import { newAircraft, stepAircraft } from "../air/flight";
import { postSolid } from "./solids";

const flat = () => 0;
test("a slow hit stops against wood, a fast hit takes the trunk but leaves nearby poles", () => {
  const index = buildObstacleIndex([postSolid(0,0,.22),postSolid(1,0,.12)],32);
  const events: boolean[] = [];
  const trees = treeDamage(flat,(_,broken)=>events.push(broken));
  const car = newCar(0,1,0);
  car.speed = 10;
  trees.car(index,car,car,1,car);
  expect(trees.wood({x:0,z:0.22})).toBe(true);
  expect(insideAny(0,0,index)).toBe(true);
  trees.update(0,0,1);
  car.speed = 36;
  trees.car(index,car,car,1,car);
  expect(car.speed).toBeLessThan(23);
  expect(insideAny(0,0,index)).toBe(false);
  expect(insideAny(1,0,index)).toBe(true);
  expect(events).toEqual([false,true]);
});

test("a jet loses speed in one tree and hangs in the next, but clears both at altitude", () => {
  const index = buildObstacleIndex([postSolid(0,0,.22),postSolid(0,-4,.22)],32);
  const trees = treeDamage(flat,()=>{});
  const a = newAircraft(0,50,-9,flat,0,"fighter");
  a.grounded = false;
  a.speed = 42;
  trees.aircraft(index,{x:0,z:1,y:50},a);
  expect(a.speed).toBe(42);
  a.y = 6;
  trees.aircraft(index,{x:0,z:1,y:6},a);
  expect(a.caught).toBe(true);
  expect(insideAny(0,0,index)).toBe(false);
  expect(insideAny(0,-4,index)).toBe(true);
  stepAircraft(a,{throttle:1,pitch:0,roll:0,yaw:0},1,flat);
  expect(a.y).toBe(6);
});

test("parachute catches at crown level but not above the tree", () => {
  const trees = treeDamage(flat,()=>{});
  const index = buildObstacleIndex([postSolid(0,0,.22)],32);
  expect(trees.snag(index,{x:1,y:3.5,z:1})).toBe(true);
  expect(trees.snag(index,{x:1,y:15,z:1})).toBe(false);
});

test("flight only hits solid spans at the current altitude", async () => {
  const {airContact,moveBody} = await import("./obstacles");
  const roof = postSolid(0,0,3), pole = postSolid(1,0,.12);
  const index = buildObstacleIndex([roof,pole],32);
  const spans = new Map([[roof,{bottom:4,top:8}]]);
  expect(airContact({x:1,y:3,z:0},index,spans)).toBeUndefined();
  expect(airContact({x:1,y:6,z:0},index,spans)).toBeDefined();
  expect(airContact({x:1,y:8.1,z:0},index,spans)).toBeUndefined();
  expect(moveBody(undefined,{x:1,z:0},0.3,index,spans,13,13)).toEqual({x:1,z:0});
});
