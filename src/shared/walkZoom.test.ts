import { expect, test } from "vitest";
import { createPlayer } from "./port";

const places = { places: [{ name: "Harlech", kind: "town", x: 0, z: 0 }], areas: [] };
const flat = () => 10;
const still = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, run: false, jump: false };

test("on-foot scrolling eases in and back out without moving the player", () => {
  const player = createPlayer(0, 0, flat, places);
  const frame = (key?: string, lb = false) => player.step({ ...still, lb, keysPressed: key ? [key] : [] }, 1/60);
  const start = frame();
  expect(frame("wheelUp", true).camera.z).toBeCloseTo(start.camera.z);
  const first = frame("wheelUp").camera.z;
  expect(first).toBeLessThan(start.camera.z);
  for (let i=0; i<60; i++) frame();
  expect(frame().camera.z).toBeLessThan(first);
  frame("wheelDown");
  for (let i=0; i<60; i++) frame();
  const end = frame();
  expect(end.camera.z).toBeCloseTo(start.camera.z);
  expect(end.z).toBe(start.z);
});

test("D steers gradually with the follow camera, mouse adds yaw and aiming keeps strafe",()=>{
  const player=createPlayer(0,0,flat,places);
  const frame=(keysHeld:string[],mouseX=0,mouseY=0)=>player.step({...still,keysHeld,mouseX,mouseY},1/60);
  const start=frame([]);
  let v=start;
  for(let i=0;i<6;i++) v=frame(["right"]);
  expect(v.yaw-start.yaw).toBeLessThan(0);
  expect(v.yaw-start.yaw).toBeGreaterThan(-0.06);
  for(let i=6;i<60;i++) v=frame(["right"]);
  expect(v.yaw-start.yaw).toBeGreaterThan(-1.2);
  expect(v.yaw-start.yaw).toBeLessThan(-0.9);
  expect(frame([]).yaw).toBeCloseTo(v.yaw);
  expect(v.x).toBeGreaterThan(start.x);
  expect(v.camera.x).toBeLessThan(v.x);
  const aim=frame(["aim","left"],12,8);
  expect(aim.yaw).toBeLessThan(v.yaw);
  expect(aim.pitch).toBeLessThan(v.pitch);
  expect(frame(["aim","left"]).yaw).toBeCloseTo(aim.yaw);
  expect(frame(["lookLeft"]).yaw).toBeCloseTo(aim.yaw);
});

test("walking preserves the released arrow angle without changing the movement vector",()=>{
  const player=createPlayer(0,0,flat,places);
  const frame=(keysHeld:string[])=>player.step({...still,keysHeld},1/60);
  for(let i=0;i<45;i++) frame(["lookLeft"]);
  const start=frame([]);
  expect(Math.abs(start.camera.x-start.x)).toBeGreaterThan(1);
  let end=start;
  for(let i=0;i<60;i++) end=frame(["forward"]);
  expect(end.camera.x-end.x).toBeCloseTo(start.camera.x-start.x);
  expect(end.camera.z-end.z).toBeCloseTo(start.camera.z-start.z);
  expect(end.x).toBeCloseTo(start.x);
  expect(end.z).toBeLessThan(start.z);
  expect(end.target.x-end.x).toBeCloseTo(start.target.x-start.x);
});

test("releasing the arrows keeps a car camera offset after the stick settles",()=>{
  const player=createPlayer(0,0,flat,places);
  const start=player.step({...still,use:true},1/60);
  expect(start.mode).toBe("drive");
  let turned=start;
  for(let i=0;i<30;i++) turned=player.step({...still,keyLookX:1},1/60);
  expect(Math.abs(turned.yaw-start.yaw)).toBeGreaterThan(0.9);
  let end=turned;
  for(let i=0;i<120;i++) end=player.step(still,1/60);
  expect(end.yaw).toBeCloseTo(turned.yaw);
});
